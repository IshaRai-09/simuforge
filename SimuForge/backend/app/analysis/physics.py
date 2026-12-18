from __future__ import annotations

import copy
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from ..schemas.analysis import AnalysisFinding
from ..schemas.simulation import SimulationRunResult


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def findings_from_simulation(result: SimulationRunResult, objects: list[dict[str, Any]] | None = None) -> list[AnalysisFinding]:
    names = {item.get("id"): item.get("name", item.get("id")) for item in (objects or [])}
    for summary in result.body_summaries:
        names.setdefault(summary.id, summary.name)
    findings: list[AnalysisFinding] = []

    pairs: set[tuple[str, str]] = set()
    for collision in result.collisions:
        a, b = collision.body_a, collision.body_b
        if "ground" in (a, b):
            continue
        key = tuple(sorted((a, b)))
        if key in pairs:
            continue
        pairs.add(key)
        findings.append(
            AnalysisFinding(
                id=str(uuid4()),
                type="object-collision" if not str(b).startswith("obs") else "obstacle-collision",
                severity="high",
                objectIds=[a, b],
                title="Contact event during physics run",
                problem=f"{names.get(a, a)} contacted {names.get(b, b)} during the PyBullet run.",
                evidence=(
                    f"t={collision.time_s:.3f}s, penetration={collision.penetration_m:.4f}m, "
                    f"normal force={collision.normal_force_n:.2f}N, point={collision.contact_point_m}"
                ),
                rootCause="Insufficient clearance, overlapping initial placement, or unconstrained swing/slide into another body.",
                correction="Increase separation along the contact axis, add a stop, or shorten the moving link.",
                expectedImprovement="Non-ground contacts should drop on a verification rerun.",
                explanation=f"{names.get(a, a)} contacted {names.get(b, b)}.",
                timestamp=_now(),
                proposedPatch={"action": "separate", "objectId": b if b != "ground" else a, "delta": [0.35, 0.0, 0.0]},
            )
        )

    for summary in result.body_summaries:
        if summary.is_static:
            continue
        if summary.displacement_m > 0.25 or not summary.settled:
            findings.append(
                AnalysisFinding(
                    id=str(uuid4()),
                    type="excessive-movement" if summary.displacement_m > 0.4 else "stability",
                    severity="high" if summary.displacement_m > 0.5 else "medium",
                    objectIds=[summary.id],
                    title=f"{summary.name} did not remain stable",
                    problem=f"{summary.name} moved {summary.displacement_m:.3f} m and settled={summary.settled}.",
                    evidence=(
                        f"initial={summary.initial_position_m} final={summary.final_position_m} "
                        f"minY={summary.min_y_m:.3f}m peakSpeed={summary.max_speed_mps:.3f}m/s"
                    ),
                    rootCause="High center of gravity, low friction, missing support, or unconstrained joints under gravity.",
                    correction="Widen the base, lower the mass center, increase friction, or lock unused degrees of freedom.",
                    expectedImprovement="Peak displacement and residual speed should decrease on the verification run.",
                    explanation=f"{summary.name} showed residual motion or large displacement.",
                    timestamp=_now(),
                    proposedPatch={"action": "stabilize", "objectId": summary.id},
                )
            )
        if summary.min_y_m < -0.02:
            findings.append(
                AnalysisFinding(
                    id=str(uuid4()),
                    type="ground-intersection",
                    severity="medium",
                    objectIds=[summary.id],
                    title=f"{summary.name} passed below the ground plane",
                    problem=f"Minimum Y was {summary.min_y_m:.3f} m.",
                    evidence=f"min_y_m={summary.min_y_m:.4f}",
                    rootCause="Initial pose intersects the ground or collision margin tunneling.",
                    correction="Raise the object so its lowest bound is at or above Y=0.",
                    expectedImprovement="min Y should stay >= 0 after the fix is verified.",
                    explanation=f"{summary.name} went below the ground plane.",
                    timestamp=_now(),
                    proposedPatch={"action": "raise", "objectId": summary.id, "minY": 0.15},
                )
            )

    for frame in result.frames[:: max(1, len(result.frames) // 8) ]:
        for body in frame.bodies:
            if not body.joint_angles_deg:
                continue
            for index, angle in enumerate(body.joint_angles_deg):
                if abs(angle) > 175:
                    findings.append(
                        AnalysisFinding(
                            id=str(uuid4()),
                            type="robotics-config",
                            severity="medium",
                            objectIds=[body.id],
                            title=f"Joint {index + 1} approached a mechanical stop",
                            problem=f"Joint {index + 1} reached {angle:.1f}° during motion.",
                            evidence=f"t={frame.time_s:.2f}s angle={angle:.1f}°",
                            rootCause="Commanded trajectory or gravity load exceeds a practical joint limit.",
                            correction="Reduce sweep amplitude or clamp joint limits to a safer range.",
                            expectedImprovement="Peak joint angle should stay inside the configured limits.",
                            explanation="Articulated joint approached ±180°.",
                            timestamp=_now(),
                            proposedPatch={"action": "clamp-joints", "objectId": body.id},
                        )
                    )
                    break

    if not findings:
        findings.append(
            AnalysisFinding(
                id=str(uuid4()),
                type="failed-test",
                severity="info",
                objectIds=[],
                title="No physics failures recorded",
                problem="The PyBullet run completed without residual motion or non-ground contacts that exceed thresholds.",
                evidence=f"stability={result.stability_status}, collisions={len(result.collisions)}, bodies={len(result.body_summaries)}",
                rootCause="Not applicable.",
                correction="Keep the current configuration and re-test after design changes.",
                expectedImprovement="Baseline retained.",
                explanation="No dynamic failure threshold was exceeded.",
                timestamp=_now(),
            )
        )
    return findings


def apply_patch(objects: list[dict[str, Any]], patch: dict[str, Any] | None) -> list[dict[str, Any]]:
    cloned = copy.deepcopy(objects)
    if not patch:
        return cloned
    action = patch.get("action")
    target_id = patch.get("objectId")
    for obj in cloned:
        if obj.get("id") != target_id:
            if action == "separate" and obj.get("id") == patch.get("objectId"):
                pass
            continue
        transform = obj.setdefault("transform", {"position": [0, 0.5, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]})
        pos = list(transform.get("position", [0, 0.5, 0]))
        if action == "separate":
            delta = patch.get("delta") or [0.35, 0.0, 0.0]
            pos[0] += float(delta[0])
            pos[1] += float(delta[1])
            pos[2] += float(delta[2])
        elif action == "raise":
            pos[1] = max(pos[1], float(patch.get("minY", 0.15)))
        elif action == "stabilize":
            pos[1] = max(0.12, pos[1] * 0.85)
            scale = list(transform.get("scale", [1, 1, 1]))
            scale[0] = float(scale[0]) * 1.15
            scale[2] = float(scale[2]) * 1.15
            transform["scale"] = scale
            dims = obj.setdefault("dimensions", {})
            dims["width"] = float(dims.get("width", 120)) * 1.15
            dims["depth"] = float(dims.get("depth", 120)) * 1.15
        elif action == "clamp-joints" and obj.get("roboticArm"):
            arm = obj["roboticArm"]
            arm["jointAngles"] = [max(-90, min(90, float(a))) for a in arm.get("jointAngles", [])]
        transform["position"] = pos
        obj["transform"] = transform
    return cloned


def compare_runs(before: SimulationRunResult, after: SimulationRunResult) -> dict[str, Any]:
    before_contacts = len([c for c in before.collisions if "ground" not in (c.body_a, c.body_b)])
    after_contacts = len([c for c in after.collisions if "ground" not in (c.body_a, c.body_b)])
    before_disp = sum(s.displacement_m for s in before.body_summaries)
    after_disp = sum(s.displacement_m for s in after.body_summaries)
    improved_contacts = after_contacts < before_contacts
    improved_disp = after_disp <= before_disp * 0.95 or after_disp < before_disp
    verified = improved_contacts or (before_contacts == 0 and improved_disp and after.stability_status == "stable")
    if before.stability_status != "stable" and after.stability_status == "stable" and after_contacts <= before_contacts:
        verified = True
    return {
        "beforeContacts": before_contacts,
        "afterContacts": after_contacts,
        "beforeDisplacementM": round(before_disp, 4),
        "afterDisplacementM": round(after_disp, 4),
        "beforeStability": before.stability_status,
        "afterStability": after.stability_status,
        "verified": verified,
    }
