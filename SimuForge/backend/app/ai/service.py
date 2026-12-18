from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from typing import Any, Literal

import httpx
from pydantic import BaseModel, Field

from .. import config, db

logger = logging.getLogger("simuforge.ai")

SUPPORTED_KINDS = {
    "box",
    "cylinder",
    "sphere",
    "cone",
    "torus",
    "plane",
    "capsule",
    "beam",
    "shaft",
    "gear",
    "robotic-arm",
    "vehicle",
}

SUPPORTED_MATERIALS = {
    "Aluminium",
    "Steel",
    "Stainless Steel",
    "Titanium",
    "Plastic",
    "Carbon Fibre",
}


class AINotConfigured(RuntimeError):
    pass


class AIQuotaError(RuntimeError):
    pass


class PrototypeComponentSpec(BaseModel):
    name: str
    kind: Literal[
        "box", "cylinder", "sphere", "cone", "torus", "plane",
        "capsule", "beam", "shaft", "gear", "robotic-arm", "vehicle",
    ] = "box"
    material: str = "Aluminium"
    position: tuple[float, float, float] = (0.0, 0.5, 0.0)
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0)
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0)
    dimensionsMm: dict[str, float] = Field(
        default_factory=lambda: {"width": 120.0, "height": 80.0, "depth": 120.0, "radius": 60.0, "tubeRadius": 20.0, "teeth": 16.0}
    )
    massKg: float | None = None
    friction: float = 0.6


class PrototypeSpec(BaseModel):
    modelType: str = "Mobile Robot"
    material: str = "Aluminium"
    length: float = 300.0
    width: float = 180.0
    height: float = 120.0
    jointCount: int = 3
    linkLength: float = 100.0
    jointAngle: float = 35.0
    description: str = ""
    components: list[PrototypeComponentSpec] = Field(default_factory=list)
    dimensions: dict[str, Any] = Field(default_factory=dict)
    materials: list[str] = Field(default_factory=list)
    joints: list[dict[str, Any]] = Field(default_factory=list)
    motors: list[dict[str, Any]] = Field(default_factory=list)
    sensors: list[dict[str, Any]] = Field(default_factory=list)
    controllers: list[dict[str, Any]] = Field(default_factory=list)
    simulation: dict[str, Any] = Field(default_factory=lambda: {"recommendedKind": "gravity-drop", "durationS": 3.0})
    environment: dict[str, Any] = Field(default_factory=lambda: {"presetId": "indoor-lab", "obstacles": []})
    assumptions: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    source: str = "llm"


SYSTEM_PROMPT = """You are SimuForge's engineering design copilot.
You help with virtual prototyping: 3D assemblies, materials, joints, robotics, physics-test planning, and interpretation of rigid-body physics results.
Never invent numerical simulation results. If physics numbers are provided, use only those numbers.
When proposing new 3D objects OR direct state-mutating edits (e.g. moving a joint or object), respond with a JSON object after your explanation inside a fenced block:
```json
{
  "objects": [
    {
      "name": "...",
      "kind": "box|cylinder|sphere|cone|torus|plane|capsule|beam|shaft|gear|robotic-arm|vehicle",
      "material": "Aluminium|Steel|Stainless Steel|Titanium|Plastic|Carbon Fibre",
      "position": [0, 0.6, 0],
      "rotation": [0, 0, 0],
      "scale": [1, 1, 1],
      "dimensionsMm": {"width": 120, "height": 80, "depth": 120, "radius": 60, "tubeRadius": 20, "teeth": 16}
    }
  ],
  "actions": [
    {
      "type": "set_joint_angle|move_object|set_material",
      "objectId": "...",
      "jointIndex": 1,
      "angleDeg": 30,
      "position": [0, 0.5, 0],
      "material": "Steel"
    }
  ],
  "notes": "..."
}
```
Kinds must be from the supported list. Positions are scene units (1 unit = 0.1 m).
If the user only asks a question, omit objects and actions.
Be concise, technical, and honest about limitations (no FEA/CFD/certification).
"""

_TOKEN_USAGE_LOG: list[dict[str, Any]] = []


def get_usage_summary() -> dict[str, Any]:
    return {
        "calls": len(_TOKEN_USAGE_LOG),
        "totalTokens": sum(int(item.get("totalTokens", 0)) for item in _TOKEN_USAGE_LOG),
        "recent": _TOKEN_USAGE_LOG[-10:],
    }


def _extract_json(text: str) -> dict[str, Any] | None:
    fenced = re.search(r"```json\s*(\{.*?\})\s*```", text, re.S)
    blob = fenced.group(1) if fenced else None
    if not blob:
        match = re.search(r"(\{.*\})", text, re.S)
        blob = match.group(1) if match else None
    if not blob:
        return None
    try:
        data = json.loads(blob)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def _raise_for_provider_status(response: httpx.Response) -> None:
    if response.status_code == 429:
        raise AIQuotaError(
            "AI provider rate limit or quota exceeded (HTTP 429). Check billing/quota or retry shortly."
        )
    if response.status_code in {401, 403}:
        raise AINotConfigured(
            f"AI provider rejected credentials (HTTP {response.status_code}). Verify your API key in backend/.env."
        )
    response.raise_for_status()


async def complete_chat(messages: list[dict[str, str]], *, json_mode: bool = False) -> str:
    if not config.ai_configured():
        raise AINotConfigured(
            "No AI provider key is configured. Set AI_PROVIDER (openai|anthropic|gemini) and "
            "OPENAI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY in backend/.env."
        )
    last_exc: Exception | None = None
    for attempt in range(3):
        t0 = time.perf_counter()
        try:
            if config.AI_PROVIDER == "anthropic":
                result, tokens = await _anthropic(messages)
            elif config.AI_PROVIDER == "gemini":
                result, tokens = await _gemini(messages, json_mode=json_mode)
            else:
                result, tokens = await _openai_compatible(messages, json_mode=json_mode)
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
            _TOKEN_USAGE_LOG.append(
                {"provider": config.AI_PROVIDER, "totalTokens": tokens, "latencyMs": elapsed_ms}
            )
            logger.info("AI call provider=%s tokens=%s latency_ms=%s", config.AI_PROVIDER, tokens, elapsed_ms)
            return result
        except (AINotConfigured, AIQuotaError):
            raise
        except (httpx.TimeoutException, httpx.HTTPStatusError, httpx.TransportError) as exc:
            last_exc = exc
            if attempt < 2:
                await asyncio.sleep(0.6 * (attempt + 1))
                continue
            raise
    assert last_exc is not None
    raise last_exc


async def _openai_compatible(messages: list[dict[str, str]], *, json_mode: bool) -> tuple[str, int]:
    payload: dict[str, Any] = {
        "model": config.OPENAI_MODEL,
        "messages": messages,
        "temperature": 0.2,
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            f"{config.OPENAI_BASE_URL}/chat/completions",
            headers={"Authorization": f"Bearer {config.OPENAI_API_KEY}"},
            json=payload,
        )
        _raise_for_provider_status(response)
        data = response.json()
    tokens = int((data.get("usage") or {}).get("total_tokens") or 0)
    return str(data["choices"][0]["message"]["content"]), tokens


async def _anthropic(messages: list[dict[str, str]]) -> tuple[str, int]:
    system = " ".join(m["content"] for m in messages if m["role"] == "system")
    user_messages = [m for m in messages if m["role"] != "system"]
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": config.ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": config.ANTHROPIC_MODEL,
                "max_tokens": 2000,
                "system": system,
                "messages": user_messages,
            },
        )
        _raise_for_provider_status(response)
        data = response.json()
    usage = data.get("usage") or {}
    tokens = int(usage.get("input_tokens", 0)) + int(usage.get("output_tokens", 0))
    return "".join(part.get("text", "") for part in data.get("content", [])), tokens


async def _gemini(messages: list[dict[str, str]], *, json_mode: bool) -> tuple[str, int]:
    system_parts = [m["content"] for m in messages if m["role"] == "system"]
    contents = []
    for m in messages:
        if m["role"] == "system":
            continue
        role = "model" if m["role"] == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": m["content"]}]})
    payload: dict[str, Any] = {
        "contents": contents,
        "generationConfig": {"temperature": 0.2},
    }
    if system_parts:
        payload["systemInstruction"] = {"parts": [{"text": "\n".join(system_parts)}]}
    if json_mode:
        payload["generationConfig"]["responseMimeType"] = "application/json"

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(url, params={"key": config.GEMINI_API_KEY}, json=payload)
        _raise_for_provider_status(response)
        data = response.json()
    candidates = data.get("candidates") or []
    if not candidates:
        return "", 0
    parts = candidates[0].get("content", {}).get("parts") or []
    tokens = int((data.get("usageMetadata") or {}).get("totalTokenCount") or 0)
    return "".join(str(part.get("text", "")) for part in parts), tokens


def _offline_prototype_spec(prompt: str, category: str) -> PrototypeSpec:
    text = prompt.lower()
    material = (
        "Carbon Fibre" if "carbon" in text
        else "Plastic" if ("plastic" in text or "polymer" in text)
        else "Titanium" if "titanium" in text
        else "Steel" if "steel" in text
        else "Aluminium"
    )
    warnings: list[str] = ["Generated using deterministic offline fallback (no live AI key configured)."]
    if any(word in text for word in ["fluid", "cfd", "thermal", "fea", "stress"]):
        warnings.append("FEA/CFD/thermal solvers are not supported; rigid-body dynamics only.")

    if any(word in text for word in ["arm", "gripper", "manipulator"]):
        return PrototypeSpec(
            modelType="Robotic Arm",
            material=material,
            length=150,
            width=150,
            height=300,
            jointCount=3,
            linkLength=110,
            jointAngle=30,
            description=f"3-DOF articulated robotic arm ({material}) generated from prompt.",
            components=[
                PrototypeComponentSpec(
                    name="3-DOF Robotic Arm",
                    kind="robotic-arm",
                    material=material,
                    position=(0.0, 0.0, 0.0),
                    dimensionsMm={"width": 150, "height": 300, "depth": 150, "radius": 75, "tubeRadius": 15, "teeth": 12},
                )
            ],
            materials=[material],
            joints=[{"index": i, "type": "revolute", "limitsDeg": [-180, 180]} for i in range(3)],
            motors=[{"joint": i, "type": "position-servo", "kp": 60} for i in range(3)],
            sensors=[{"type": "raycast", "rangeM": 2.0}],
            controllers=[{"type": "joint-sweep", "language": "arduino-c"}],
            simulation={"recommendedKind": "joint-sweep", "durationS": 3.0},
            environment={"presetId": "robotics-arena"},
            assumptions=["1 scene unit = 0.1 m; rigid-body MuJoCo stepping."],
            warnings=warnings,
            source="offline-fallback",
        )

    if any(word in text for word in ["wheel", "vehicle", "rover", "mobile", "warehouse", "obstacle"]):
        preset = "warehouse" if "warehouse" in text else "obstacle-course" if "obstacle" in text else "indoor-lab"
        return PrototypeSpec(
            modelType="Mobile Robot",
            material=material,
            length=340,
            width=220,
            height=120,
            description=f"4-wheel mobile robot ({material}) with obstacle avoidance sensor.",
            components=[
                PrototypeComponentSpec(
                    name="4-Wheel Autonomous Rover",
                    kind="vehicle",
                    material=material,
                    position=(0.0, 0.78, 0.0),
                    dimensionsMm={"width": 340, "height": 120, "depth": 220, "radius": 45, "tubeRadius": 20, "teeth": 16},
                )
            ],
            materials=[material],
            joints=[{"type": "wheel-hinge", "count": 4}, {"type": "front-steer", "count": 2}],
            motors=[{"type": "velocity-wheel-drive", "count": 4}],
            sensors=[{"type": "forward-raycast", "rangeM": 2.0}],
            controllers=[{"type": "obstacle-avoidance", "language": "arduino-c"}],
            simulation={"recommendedKind": "obstacle-avoidance" if "obstacle" in text else "vehicle-navigation", "durationS": 3.5},
            environment={"presetId": preset},
            assumptions=["Rigid-body wheel traction modeled in MuJoCo."],
            warnings=warnings,
            source="offline-fallback",
        )

    return PrototypeSpec(
        modelType="Mechanical Assembly",
        material=material,
        length=240,
        width=160,
        height=120,
        description=f"Mechanical prototype ({material}) for {category}.",
        components=[
            PrototypeComponentSpec(
                name="Primary Chassis Block",
                kind="box",
                material=material,
                position=(0.0, 0.6, 0.0),
                dimensionsMm={"width": 240, "height": 120, "depth": 160, "radius": 60, "tubeRadius": 20, "teeth": 16},
            )
        ],
        materials=[material],
        simulation={"recommendedKind": "gravity-drop", "durationS": 3.0},
        environment={"presetId": "indoor-lab"},
        assumptions=["Rigid-body mass estimated from material density."],
        warnings=warnings,
        source="offline-fallback",
    )


def _validate_and_normalize_spec(raw: dict[str, Any], prompt: str, category: str) -> PrototypeSpec:
    warnings = list(raw.get("warnings") or [])
    raw_comps = raw.get("components") or []
    valid_comps: list[PrototypeComponentSpec] = []
    for comp in raw_comps:
        if not isinstance(comp, dict):
            continue
        k = str(comp.get("kind", "box")).lower()
        if k not in SUPPORTED_KINDS:
            warnings.append(f"Unsupported component kind '{k}' was omitted rather than faked.")
            continue
        mat = str(comp.get("material", raw.get("material", "Aluminium")))
        if mat not in SUPPORTED_MATERIALS:
            mat = "Aluminium"
        valid_comps.append(PrototypeComponentSpec.model_validate({**comp, "kind": k, "material": mat}))

    merged = {
        **raw,
        "components": [c.model_dump() for c in valid_comps],
        "warnings": warnings,
        "source": "llm",
    }
    if not merged.get("description"):
        merged["description"] = f"AI-generated prototype for {category}: {prompt[:120]}"
    return PrototypeSpec.model_validate(merged)


async def interpret_prototype(prompt: str, category: str) -> dict[str, Any]:
    if not config.ai_configured():
        return _offline_prototype_spec(prompt, category).model_dump()

    messages = [
        {
            "role": "system",
            "content": (
                "Return ONLY JSON matching keys: modelType, material, length, width, height, "
                "jointCount, linkLength, jointAngle, description, components (array of {name, kind, material, position, rotation, scale, dimensionsMm}), "
                "joints, motors, sensors, controllers, simulation ({recommendedKind, durationS}), environment ({presetId}), assumptions, warnings. "
                f"Supported component kinds: {sorted(SUPPORTED_KINDS)}. "
                f"Supported materials: {sorted(SUPPORTED_MATERIALS)}. Dimensions in mm."
            ),
        },
        {"role": "user", "content": f"Category: {category}\nPrompt: {prompt}"},
    ]
    text = await complete_chat(messages, json_mode=True)
    parsed = _extract_json(text) or json.loads(text)
    spec = _validate_and_normalize_spec(parsed, prompt, category)
    return spec.model_dump()


async def refine_prototype(prompt: str, current_spec: dict[str, Any], category: str) -> dict[str, Any]:
    if not config.ai_configured():
        updated = dict(current_spec)
        text = prompt.lower()
        if "wheel" in text or "larger" in text or "bigger" in text:
            updated["length"] = round(float(updated.get("length", 300)) * 1.2)
            updated["height"] = round(float(updated.get("height", 120)) * 1.15)
        elif "strong" in text or "steel" in text:
            updated["material"] = "Steel"
        elif "light" in text or "carbon" in text:
            updated["material"] = "Carbon Fibre"
        diff = {
            "summary": f"Offline refinement for '{prompt}'",
            "changedFields": [k for k in ("material", "length", "width", "height", "jointCount") if updated.get(k) != current_spec.get(k)],
        }
        return {"spec": updated, "diff": diff}

    messages = [
        {
            "role": "system",
            "content": "You refine an existing SimuForge PrototypeSpec JSON based on user instructions. Return ONLY the full updated JSON.",
        },
        {
            "role": "user",
            "content": f"Category: {category}\nCurrent spec:\n{json.dumps(current_spec)}\nRefinement request: {prompt}",
        },
    ]
    text = await complete_chat(messages, json_mode=True)
    parsed = _extract_json(text) or json.loads(text)
    spec = _validate_and_normalize_spec(parsed, prompt, category).model_dump()
    changed = [k for k in ("modelType", "material", "length", "width", "height", "jointCount", "linkLength") if spec.get(k) != current_spec.get(k)]
    return {"spec": spec, "diff": {"summary": f"Refined prototype per '{prompt}'", "changedFields": changed}}


async def copilot_turn(
    user_text: str,
    context: dict[str, Any],
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    baselines = db.list_baselines(limit=3)
    enriched_context = {**context, "validatedBaselines": baselines}
    context_json = json.dumps(enriched_context, default=str)[:12000]
    messages: list[dict[str, str]] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "system", "content": f"Current project/scene context JSON:\n{context_json}"},
    ]
    for item in (history or [])[-10:]:
        role = item.get("role", "user")
        content = item.get("content") or item.get("text") or ""
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": str(content)[:4000]})
    messages.append({"role": "user", "content": user_text})

    text = await complete_chat(messages)
    parsed = _extract_json(text)
    return {"reply": text, "structured": parsed, "provider": config.AI_PROVIDER, "usage": get_usage_summary()}


async def analyze_with_ai(findings: list[dict[str, Any]], simulation: dict[str, Any], objects: list[dict[str, Any]]) -> str:
    baselines = db.list_baselines(limit=3)
    messages = [
        {
            "role": "system",
            "content": (
                SYSTEM_PROMPT
                + " Explain the physics findings using ONLY confirmed simulation telemetry. "
                "Distinguish confirmed simulation facts from engineering hypotheses. "
                "Include probable cause, recommended modification, expected benefit, and verification method."
            ),
        },
        {
            "role": "user",
            "content": json.dumps(
                {"findings": findings, "simulation": simulation, "objects": objects, "baselines": baselines},
                default=str,
            )[:14000],
        },
    ]
    return await complete_chat(messages)
