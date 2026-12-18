from __future__ import annotations

import re
from typing import Any
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from . import auth, config, db
from .ai.service import (
    AINotConfigured,
    AIQuotaError,
    analyze_with_ai,
    copilot_turn,
    get_usage_summary,
    interpret_prototype,
    refine_prototype,
)
from .analysis.physics import apply_patch, compare_runs, findings_from_simulation
from .reports.pdf import build_project_pdf
from .schemas.analysis import AnalysisFinding, AnalysisRequest, ApplyFixRequest, ApplyFixResponse
from .simulation.engine import (
    PHYSICS_AVAILABLE,
    PYBULLET_AVAILABLE,
    engine_status,
    run_physics_simulation,
    scene_objects_to_request,
)

SCENE_TO_M = 0.1

app = FastAPI(
    title="SimuForge API",
    version="1.0.0",
    description="PyBullet physics, design copilot, analysis, and project persistence for SimuForge.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def to_frontend_simulation(result, kind: str) -> dict[str, Any]:
    frames = []
    series = []
    for frame in result.frames:
        bodies = []
        max_speed = 0.0
        for body in frame.bodies:
            pos_scene = [c / SCENE_TO_M for c in body.position_m]
            vel_scene = [c / SCENE_TO_M for c in body.linear_velocity_mps]
            max_speed = max(max_speed, body.speed_mps)
            bodies.append(
                {
                    "id": body.id,
                    "name": next((s.name for s in result.body_summaries if s.id == body.id), body.id),
                    "position": pos_scene,
                    "velocity": vel_scene,
                    "rotation": list(body.rotation_deg),
                    "isStatic": False,
                    "half": [0.1, 0.1, 0.1],
                    "jointAngles": body.joint_angles_deg,
                    "speedMps": body.speed_mps,
                    "sensorDistanceM": body.sensor_distance_m,
                }
            )
        frames.append({"time": frame.time_s, "bodies": bodies, "contacts": frame.active_contacts})
        series.append({"time": frame.time_s, "maxSpeedMps": max_speed, "contacts": frame.active_contacts})

    collisions = [
        {
            "time": c.time_s,
            "bodyA": c.body_a,
            "bodyB": c.body_b,
            "point": list(c.contact_point_m),
            "penetrationM": c.penetration_m,
            "normalForceN": c.normal_force_n,
        }
        for c in result.collisions
    ]
    body_metrics = [
        {
            "id": s.id,
            "name": s.name,
            "displacementM": round(s.displacement_m, 4),
            "minYM": round(s.min_y_m, 4),
            "maxSpeedMps": round(s.max_speed_mps, 4),
            "collisionCount": s.collision_count,
            "settled": s.settled,
            "finalPosition": [c / SCENE_TO_M for c in s.final_position_m],
        }
        for s in result.body_summaries
    ]
    non_ground = [c for c in result.collisions if "ground" not in (c.body_a, c.body_b)]
    passed = result.stability_status == "stable" and len(non_ground) == 0
    logs = list(result.notes) + list(result.warnings)
    return {
        "id": result.simulation_id,
        "engine": f"{result.engine} {result.engine_version}",
        "status": result.status,
        "kind": kind,
        "createdAt": result.created_at_iso,
        "durationS": result.duration_s,
        "collisionCount": len(result.collisions),
        "stabilityStatus": result.stability_status,
        "stabilityScore": getattr(result, "stability_score", 100.0),
        "warnings": result.warnings,
        "notes": result.notes,
        "bodyMetrics": body_metrics,
        "issueCount": len(non_ground),
        "passed": passed,
        "frames": frames,
        "collisions": collisions,
        "series": series,
        "logs": logs,
        "timeStepS": result.time_step_s,
        "sampleFps": result.sample_fps,
        "totalSteps": result.total_steps,
    }


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "engine": engine_status(),
        "physicsAvailable": PHYSICS_AVAILABLE,
        "pybullet": PYBULLET_AVAILABLE,
        "database": config.database_backend(),
        "aiConfigured": config.ai_configured(),
        "aiProvider": config.AI_PROVIDER if config.ai_configured() else "none",
    }


SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,120}$")


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=6, max_length=200)
    name: str = Field(..., min_length=1, max_length=120)
    accountType: str = Field(default="personal")


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=1, max_length=200)


@app.post("/api/auth/register")
def auth_register(payload: RegisterRequest, request: Request) -> dict[str, Any]:
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if db.get_user_by_email(email):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    pw_hash = auth.hash_password(payload.password)
    user = db.create_user(email, payload.name, payload.accountType, pw_hash)
    client_ip = request.client.host if request.client else "unknown"
    token, _ = auth.create_token(
        subject=user["id"],
        is_guest=False,
        email=user["email"],
        name=user["name"],
        ip_address=client_ip,
    )
    return {"user": user, "token": token, "isGuest": False}


@app.post("/api/auth/login")
def auth_login(payload: LoginRequest, request: Request) -> dict[str, Any]:
    record = db.get_user_by_email(payload.email)
    if not record or not auth.verify_password(payload.password, record["passwordHash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    client_ip = request.client.host if request.client else "unknown"
    token, _ = auth.create_token(
        subject=record["id"],
        is_guest=False,
        email=record["email"],
        name=record["name"],
        ip_address=client_ip,
    )
    user = {
        "id": record["id"],
        "email": record["email"],
        "name": record["name"],
        "accountType": record["accountType"],
        "createdAt": record["createdAt"],
    }
    return {"user": user, "token": token, "isGuest": False}


@app.post("/api/auth/guest")
def auth_guest(request: Request) -> dict[str, Any]:
    guest_id = f"guest_{uuid4().hex[:12]}"
    client_ip = request.client.host if request.client else "unknown"
    token, _ = auth.create_token(
        subject=guest_id,
        is_guest=True,
        name="Guest Engineer",
        ip_address=client_ip,
    )
    used = db.get_guest_generations([guest_id, f"ip:{client_ip}"])
    remaining = max(0, auth.GUEST_AI_GENERATION_LIMIT - used)
    return {
        "user": {"id": guest_id, "name": "Guest Engineer", "email": None, "accountType": "guest"},
        "token": token,
        "isGuest": True,
        "guestAiLimit": auth.GUEST_AI_GENERATION_LIMIT,
        "guestAiUsed": used,
        "guestAiRemaining": remaining,
    }


@app.post("/api/auth/logout")
def auth_logout(identity: auth.AuthIdentity = Depends(auth.get_optional_identity)) -> dict[str, bool]:
    if identity.token_id:
        db.delete_session_record(identity.token_id)
    return {"loggedOut": True}


@app.get("/api/auth/me")
def auth_me(identity: auth.AuthIdentity = Depends(auth.get_optional_identity)) -> dict[str, Any]:
    used = db.get_guest_generations(auth.guest_usage_keys(identity)) if identity.is_guest else 0
    return {
        "authenticated": identity.authenticated,
        "isGuest": identity.is_guest,
        "user": {
            "id": identity.user_id or identity.guest_key,
            "email": identity.email,
            "name": identity.name,
        },
        "guestAiLimit": auth.GUEST_AI_GENERATION_LIMIT if identity.is_guest else None,
        "guestAiUsed": used if identity.is_guest else None,
        "guestAiRemaining": max(0, auth.GUEST_AI_GENERATION_LIMIT - used) if identity.is_guest else None,
    }


def _validate_project_id(project_id: str) -> str:
    if not SAFE_ID_RE.match(project_id):
        raise HTTPException(status_code=400, detail="Invalid project ID format.")
    return project_id


def _effective_owner(identity: auth.AuthIdentity) -> str | None:
    return identity.user_id or identity.guest_key


@app.get("/api/projects")
def get_projects(identity: auth.AuthIdentity = Depends(auth.get_optional_identity)) -> list[dict[str, Any]]:
    return list(db.load_projects(owner_id=_effective_owner(identity)).values())


@app.get("/api/projects/{project_id}")
def get_project(
    project_id: str,
    identity: auth.AuthIdentity = Depends(auth.get_optional_identity),
) -> dict[str, Any]:
    _validate_project_id(project_id)
    project, owner_id = db.get_project_by_id(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    caller_owner = _effective_owner(identity)
    if owner_id is not None and owner_id != caller_owner:
        raise HTTPException(status_code=403, detail="You do not have access to this project.")
    return project


@app.put("/api/projects/{project_id}")
def put_project(
    project_id: str,
    payload: dict[str, Any],
    identity: auth.AuthIdentity = Depends(auth.get_optional_identity),
) -> dict[str, Any]:
    _validate_project_id(project_id)
    if payload.get("id") not in (None, project_id):
        raise HTTPException(status_code=400, detail="Project ID in body does not match route ID")
    existing, owner_id = db.get_project_by_id(project_id)
    caller_owner = _effective_owner(identity)
    if existing and owner_id is not None and owner_id != caller_owner:
        raise HTTPException(status_code=403, detail="You do not have permission to modify this project.")
    return db.upsert_project(project_id, payload, owner_id=caller_owner)


@app.delete("/api/projects/{project_id}")
def delete_project(
    project_id: str,
    identity: auth.AuthIdentity = Depends(auth.get_optional_identity),
) -> dict[str, bool]:
    _validate_project_id(project_id)
    existing, owner_id = db.get_project_by_id(project_id)
    caller_owner = _effective_owner(identity)
    if existing and owner_id is not None and owner_id != caller_owner:
        raise HTTPException(status_code=403, detail="You do not have permission to delete this project.")
    db.delete_project_record(project_id)
    return {"deleted": True}


def _static_geometry_findings(objects: list[dict[str, Any]], environment: dict[str, Any]) -> list[AnalysisFinding]:
    from datetime import datetime, timezone

    now = datetime.now(timezone.utc).isoformat()

    def box_of(obj: dict[str, Any]) -> tuple[list[float], list[float]]:
        transform = obj.get("transform", {})
        position = transform.get("position", [0, 0, 0])
        scale = transform.get("scale", [1, 1, 1])
        dimensions = obj.get("dimensions", {})
        size = [
            float(dimensions.get("width", 100)) / 100,
            float(dimensions.get("height", 100)) / 100,
            float(dimensions.get("depth", 100)) / 100,
        ]
        half = [max(0.005, size[i] * abs(float(scale[i])) / 2) for i in range(3)]
        center = [float(position[i]) for i in range(3)]
        return [center[i] - half[i] for i in range(3)], [center[i] + half[i] for i in range(3)]

    def overlap(a, b) -> bool:
        return all(a[0][axis] <= b[1][axis] and a[1][axis] >= b[0][axis] for axis in range(3))

    visible = [obj for obj in objects if obj.get("visible", True)]
    boxes = [(obj, box_of(obj)) for obj in visible]
    findings: list[AnalysisFinding] = []
    for index, (a, box_a) in enumerate(boxes):
        for b, box_b in boxes[index + 1 :]:
            if overlap(box_a, box_b):
                findings.append(
                    AnalysisFinding(
                        id=str(uuid4()),
                        type="object-collision",
                        severity="high",
                        objectIds=[a.get("id", ""), b.get("id", "")],
                        title="Prototype parts intersect",
                        problem=f"{a.get('name')} and {b.get('name')} overlap in bounding-box space.",
                        evidence="Static AABB overlap before physics stepping.",
                        rootCause="Initial placement occupies the same volume.",
                        correction="Separate the parts and re-run the scan.",
                        expectedImprovement="Static overlap should disappear.",
                        explanation=f"{a.get('name','Object')} and {b.get('name','Object')} overlap.",
                        timestamp=now,
                        proposedPatch={"action": "separate", "objectId": b.get("id"), "delta": [0.35, 0.0, 0.0]},
                    )
                )
    env_size = float(environment.get("environmentSize", 8)) / 2
    for obj, box in boxes:
        if environment.get("hasGroundPlane", True) and box[0][1] < -0.02:
            findings.append(
                AnalysisFinding(
                    id=str(uuid4()),
                    type="ground-intersection",
                    severity="medium",
                    objectIds=[obj.get("id", "")],
                    title="Object intersects ground",
                    problem=f"{obj.get('name')} is below the environment ground plane.",
                    evidence=f"minY={box[0][1]:.3f} scene units",
                    rootCause="Object origin/dimensions place geometry under Y=0.",
                    correction="Raise the object so its lowest point is above ground.",
                    expectedImprovement="minY >= 0 after the change.",
                    explanation=f"{obj.get('name','Object')} is below the ground plane.",
                    timestamp=now,
                    proposedPatch={"action": "raise", "objectId": obj.get("id"), "minY": 0.15},
                )
            )
        if box[0][0] < -env_size or box[1][0] > env_size or box[0][2] < -env_size or box[1][2] > env_size:
            findings.append(
                AnalysisFinding(
                    id=str(uuid4()),
                    type="invalid-placement",
                    severity="medium",
                    objectIds=[obj.get("id", "")],
                    title="Object outside test bounds",
                    problem=f"{obj.get('name')} extends beyond the environment bounds.",
                    evidence=f"bounds=±{env_size} m scene half-extent",
                    rootCause="Placement or scale exceeds the configured cell.",
                    correction="Move it inside the test area or increase environment size.",
                    expectedImprovement="Object AABB inside environment bounds.",
                    explanation=f"{obj.get('name','Object')} extends beyond the environment bounds.",
                    timestamp=now,
                    proposedPatch={"action": "separate", "objectId": obj.get("id"), "delta": [-0.2, 0.0, 0.0]},
                )
            )
    return findings


@app.post("/api/analysis")
def analyze(payload: AnalysisRequest) -> list[dict[str, Any]]:
    findings: list[AnalysisFinding] = []
    if payload.simulation and payload.simulation.get("bodyMetrics"):
        # Lightweight path when only a frontend summary is supplied.
        from datetime import datetime, timezone

        now = datetime.now(timezone.utc).isoformat()
        for metric in payload.simulation.get("bodyMetrics") or []:
            if not metric.get("settled"):
                findings.append(
                    AnalysisFinding(
                        id=str(uuid4()),
                        type="stability",
                        severity="medium",
                        objectIds=[metric.get("id", "")],
                        title=f"{metric.get('name')} was not settled",
                        problem="Body still moving at end of recorded run.",
                        evidence=str(metric),
                        rootCause="Insufficient damping/support or excessive energy.",
                        correction="Widen the base or reduce drop height.",
                        expectedImprovement="settled=true on verification rerun.",
                        explanation="Unsettled rigid body.",
                        timestamp=now,
                        proposedPatch={"action": "stabilize", "objectId": metric.get("id")},
                    )
                )
    findings.extend(_static_geometry_findings(payload.objects, payload.environment))
    if not findings:
        from datetime import datetime, timezone

        findings.append(
            AnalysisFinding(
                id=str(uuid4()),
                type="failed-test",
                severity="info",
                objectIds=[],
                title="No geometric issues detected",
                problem="Static scan found no bounding-box overlap or placement issue.",
                evidence="AABB scan",
                rootCause="Not applicable.",
                correction="Run a PyBullet simulation to check dynamic behavior.",
                expectedImprovement="Dynamic confirmation of the current pose.",
                explanation="Heuristic scan found no bounding-box overlap or placement issue.",
                timestamp=datetime.now(timezone.utc).isoformat(),
            )
        )
    return [item.model_dump() for item in findings]


class SceneSimulationRequest(BaseModel):
    objects: list[dict[str, Any]]
    environment: dict[str, Any] = Field(default_factory=dict)
    kind: str = "gravity-drop"
    durationS: float = 3.0
    projectName: str = "SimuForge Prototype"


@app.post("/api/simulations")
def simulation(payload: dict[str, Any]) -> dict[str, Any]:
    if not PHYSICS_AVAILABLE:
        raise HTTPException(status_code=503, detail="No physics engine is installed on the backend.")
    try:
        if "objects" in payload:
            parsed = SceneSimulationRequest.model_validate(payload)
            request = scene_objects_to_request(
                parsed.objects,
                parsed.environment,
                kind=parsed.kind,
                duration_s=parsed.durationS,
                project_name=parsed.projectName,
            )
            kind = parsed.kind
        else:
            from .schemas.simulation import SimulationRunRequest

            request = SimulationRunRequest.model_validate(payload)
            kind = request.kind or request.test_name
            request.test_name = kind
        result = run_physics_simulation(request)
        return to_frontend_simulation(result, kind)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Simulation failed: {exc}") from exc


class CopilotRequest(BaseModel):
    message: str
    history: list[dict[str, str]] = Field(default_factory=list)
    project: dict[str, Any] | None = None
    objects: list[dict[str, Any]] = Field(default_factory=list)
    environment: dict[str, Any] = Field(default_factory=dict)
    issues: list[dict[str, Any]] = Field(default_factory=list)
    simulation: dict[str, Any] | None = None


@app.post("/api/copilot")
async def copilot(payload: CopilotRequest) -> dict[str, Any]:
    try:
        result = await copilot_turn(
            payload.message,
            {
                "project": payload.project,
                "objects": payload.objects,
                "environment": payload.environment,
                "issues": payload.issues,
                "simulation": payload.simulation,
            },
            history=payload.history,
        )
        return result
    except AINotConfigured as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except AIQuotaError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI provider error: {exc}") from exc


class PrototypePrompt(BaseModel):
    prompt: str
    category: str = "Robotics"


@app.post("/api/copilot/prototype")
async def copilot_prototype(
    payload: PrototypePrompt,
    identity: auth.AuthIdentity = Depends(auth.get_optional_identity),
) -> dict[str, Any]:
    auth.enforce_guest_ai_limit(identity)
    try:
        result = await interpret_prototype(payload.prompt, payload.category)
        remaining = auth.record_guest_ai_generation(identity)
        if remaining is not None:
            result["guestAiRemaining"] = remaining
        return result
    except AINotConfigured as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except AIQuotaError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI provider error: {exc}") from exc


@app.post("/api/analysis/physics")
def physics_analysis(payload: SceneSimulationRequest) -> dict[str, Any]:
    if not PHYSICS_AVAILABLE:
        raise HTTPException(status_code=503, detail="No physics engine is installed on the backend.")
    request = scene_objects_to_request(
        payload.objects,
        payload.environment,
        kind=payload.kind,
        duration_s=payload.durationS,
        project_name=payload.projectName,
    )
    result = run_physics_simulation(request)
    findings = findings_from_simulation(result, payload.objects)
    return {
        "simulation": to_frontend_simulation(result, payload.kind),
        "findings": [item.model_dump() for item in findings],
    }


@app.post("/api/analysis/apply-fix")
def apply_fix(payload: ApplyFixRequest) -> ApplyFixResponse:
    if not payload.approved:
        raise HTTPException(status_code=400, detail="Fixes are not applied until approved=true.")
    if not PHYSICS_AVAILABLE:
        raise HTTPException(status_code=503, detail="No physics engine is installed on the backend.")
    before_req = scene_objects_to_request(
        payload.objects,
        payload.environment,
        kind=payload.kind,
        duration_s=payload.duration_s,
        project_name=payload.project_name,
    )
    before = run_physics_simulation(before_req)
    patched = apply_patch(payload.objects, payload.finding.proposedPatch)
    after_req = scene_objects_to_request(
        patched,
        payload.environment,
        kind=payload.kind,
        duration_s=payload.duration_s,
        project_name=payload.project_name,
    )
    after = run_physics_simulation(after_req)
    comparison = compare_runs(before, after)
    remaining = [f for f in findings_from_simulation(after, patched) if f.severity != "info"]
    verified = bool(comparison["verified"] and not remaining)
    message = (
        "Verification run confirmed an improvement against the recorded metrics."
        if comparison["verified"]
        else "Verification run did not confirm the issue is resolved. The change is applied as a checkpoint only."
    )
    return ApplyFixResponse(
        checkpointNote="Checkpoint captured from the pre-fix scene before modifications.",
        patchedObjects=patched,
        before=to_frontend_simulation(before, payload.kind),
        after=to_frontend_simulation(after, payload.kind),
        comparison=comparison,
        verified=verified,
        remainingIssues=remaining,
        message=message,
    )


class ReportRequest(BaseModel):
    project: dict[str, Any]
    issues: list[dict[str, Any]] = Field(default_factory=list)
    comparison: dict[str, Any] | None = None


@app.post("/api/reports/pdf")
def report_pdf(payload: ReportRequest) -> Response:
    data = build_project_pdf(payload.project, payload.issues, payload.comparison)
    return Response(content=data, media_type="application/pdf")


@app.post("/api/analysis/explain")
async def explain_findings(payload: dict[str, Any]) -> dict[str, str]:
    try:
        text = await analyze_with_ai(
            payload.get("findings") or [],
            payload.get("simulation") or {},
            payload.get("objects") or [],
        )
        return {"reply": text}
    except AINotConfigured as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except AIQuotaError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI provider error: {exc}") from exc


class RefinePrototypeRequest(BaseModel):
    prompt: str
    currentSpec: dict[str, Any]
    category: str = "Robotics"


@app.post("/api/copilot/prototype/refine")
async def copilot_prototype_refine(
    payload: RefinePrototypeRequest,
    identity: auth.AuthIdentity = Depends(auth.get_optional_identity),
) -> dict[str, Any]:
    _ = identity
    try:
        return await refine_prototype(payload.prompt, payload.currentSpec, payload.category)
    except AINotConfigured as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except AIQuotaError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI provider error: {exc}") from exc


class BatchApplyFixRequest(BaseModel):
    objects: list[dict[str, Any]]
    environment: dict[str, Any] = Field(default_factory=dict)
    findings: list[AnalysisFinding]
    kind: str = "gravity-drop"
    duration_s: float = 3.0
    project_name: str = "SimuForge Prototype"
    approved: bool = False


@app.post("/api/analysis/apply-batch")
def apply_batch_fixes(payload: BatchApplyFixRequest) -> ApplyFixResponse:
    if not payload.approved:
        raise HTTPException(status_code=400, detail="Batch fixes are not applied until approved=true.")
    if not PHYSICS_AVAILABLE:
        raise HTTPException(status_code=503, detail="No physics engine is installed on the backend.")
    before_req = scene_objects_to_request(
        payload.objects, payload.environment, kind=payload.kind, duration_s=payload.duration_s, project_name=payload.project_name
    )
    before = run_physics_simulation(before_req)
    patched = payload.objects
    for finding in payload.findings:
        patched = apply_patch(patched, finding.proposedPatch)
    after_req = scene_objects_to_request(
        patched, payload.environment, kind=payload.kind, duration_s=payload.duration_s, project_name=payload.project_name
    )
    after = run_physics_simulation(after_req)
    comparison = compare_runs(before, after)
    remaining = [f for f in findings_from_simulation(after, patched) if f.severity != "info"]
    verified = bool(comparison["verified"] and not remaining)
    return ApplyFixResponse(
        checkpointNote=f"Batch checkpoint captured before applying {len(payload.findings)} fixes.",
        patchedObjects=patched,
        before=to_frontend_simulation(before, payload.kind),
        after=to_frontend_simulation(after, payload.kind),
        comparison=comparison,
        verified=verified,
        remainingIssues=remaining,
        message="Batch verification completed.",
    )


class BaselineCreateRequest(BaseModel):
    projectId: str
    category: str = "Robotics"
    name: str
    payload: dict[str, Any] = Field(default_factory=dict)


@app.post("/api/baselines")
def create_baseline(payload: BaselineCreateRequest) -> dict[str, Any]:
    return db.save_baseline(payload.projectId, payload.category, payload.name, payload.payload)


@app.get("/api/baselines")
def get_baselines(category: str | None = None) -> list[dict[str, Any]]:
    return db.list_baselines(category=category, limit=20)


@app.get("/api/ai/usage")
def ai_usage() -> dict[str, Any]:
    return get_usage_summary()
