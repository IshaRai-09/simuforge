from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from ..schemas.simulation import (
    BodyFrameState,
    BodySummaryMetrics,
    CollisionEventRecord,
    EnvironmentConfigInput,
    SimBodyInput,
    SimulationFrame,
    SimulationRunRequest,
    SimulationRunResult,
)
from .presets import REFERENCE_MATERIALS
from .mujoco_engine import MUJOCO_AVAILABLE, MUJOCO_VERSION, run_mujoco_simulation

SCENE_TO_M = 0.1

try:
    import pybullet as p
    import pybullet_data

    PYBULLET_AVAILABLE = True
    PYBULLET_VERSION = getattr(p, "__version__", "unknown")
except Exception:  # pragma: no cover
    p = None  # type: ignore
    pybullet_data = None
    PYBULLET_AVAILABLE = False
    PYBULLET_VERSION = "unavailable"

PHYSICS_AVAILABLE = PYBULLET_AVAILABLE or MUJOCO_AVAILABLE


def engine_status() -> str:
    if PYBULLET_AVAILABLE:
        return f"PyBullet {PYBULLET_VERSION}"
    if MUJOCO_AVAILABLE:
        return f"MuJoCo {MUJOCO_VERSION}"
    return "Physics engine unavailable"


def y_up_to_bullet(vec: tuple[float, float, float] | list[float]) -> tuple[float, float, float]:
    return (float(vec[0]), float(vec[2]), float(vec[1]))


def bullet_to_y_up(vec: tuple[float, float, float] | list[float]) -> tuple[float, float, float]:
    return (float(vec[0]), float(vec[2]), float(vec[1]))


def _quat_from_scene_euler(rotation_deg: tuple[float, float, float]) -> list[float]:
    rx, ry, rz = (math.radians(v) for v in rotation_deg)
    return list(p.getQuaternionFromEuler([rx, rz, ry]))


def _scene_euler_from_quat(quat: list[float]) -> tuple[float, float, float]:
    euler = p.getEulerFromQuaternion(quat)
    return (
        math.degrees(euler[0]),
        math.degrees(euler[2]),
        math.degrees(euler[1]),
    )


def _material(name: str) -> dict[str, Any]:
    for item in REFERENCE_MATERIALS:
        if item["name"].lower() == name.lower():
            return item
    return REFERENCE_MATERIALS[0]


def _volume_m3(body: SimBodyInput) -> float:
    w, h, d = body.size_m
    r = body.radius_m
    kind = body.kind
    if kind in {"box", "beam", "plane"}:
        return max(1e-6, w * h * d)
    if kind in {"cylinder", "shaft", "gear", "capsule"}:
        return max(1e-6, math.pi * r * r * h)
    if kind == "sphere":
        return max(1e-6, (4 / 3) * math.pi * r**3)
    if kind == "cone":
        return max(1e-6, (1 / 3) * math.pi * r * r * h)
    if kind == "torus":
        tube = max(0.005, min(r * 0.3, h / 2 if h else r * 0.3))
        return max(1e-6, 2 * math.pi * math.pi * r * tube * tube)
    if kind == "robotic-arm" and body.robotic_arm:
        lengths = body.robotic_arm.link_lengths_m or [0.1, 0.1, 0.09]
        return max(1e-6, 0.002 + sum(math.pi * 0.012**2 * max(0.04, length) for length in lengths))
    return max(1e-6, w * h * d)


def _mass_kg(body: SimBodyInput) -> float:
    if body.is_static:
        return 0.0
    if body.mass_kg and body.mass_kg > 0:
        return min(100000.0, max(0.01, body.mass_kg))
    density = float(_material("Aluminium")["density_kg_m3"])
    return min(100000.0, max(0.01, density * _volume_m3(body)))


def _create_shape(kind: str, size_m: tuple[float, float, float], radius_m: float) -> int:
    w, h, d = size_m
    half = [max(0.005, w / 2), max(0.005, d / 2), max(0.005, h / 2)]
    if kind == "sphere":
        return p.createCollisionShape(p.GEOM_SPHERE, radius=max(0.01, radius_m))
    if kind in {"cylinder", "shaft", "gear"}:
        return p.createCollisionShape(
            p.GEOM_CYLINDER,
            radius=max(0.01, radius_m),
            height=max(0.02, h),
        )
    if kind == "capsule":
        return p.createCollisionShape(
            p.GEOM_CAPSULE,
            radius=max(0.01, radius_m),
            height=max(0.02, h),
        )
    if kind == "cone":
        return p.createCollisionShape(
            p.GEOM_CYLINDER,
            radius=max(0.01, radius_m),
            height=max(0.02, h),
        )
    if kind == "torus":
        return p.createCollisionShape(
            p.GEOM_CYLINDER,
            radius=max(0.02, radius_m),
            height=max(0.02, min(h, radius_m * 0.5)),
        )
    if kind == "plane":
        return p.createCollisionShape(p.GEOM_BOX, halfExtents=[max(0.2, w / 2), max(0.2, d / 2), 0.01])
    return p.createCollisionShape(p.GEOM_BOX, halfExtents=half)


def _add_static_box(
    position_m: tuple[float, float, float],
    size_m: tuple[float, float, float],
    rotation_deg: tuple[float, float, float],
    friction: float,
) -> int:
    w, h, d = size_m
    shape = p.createCollisionShape(
        p.GEOM_BOX,
        halfExtents=[max(0.005, w / 2), max(0.005, d / 2), max(0.005, h / 2)],
    )
    body_id = p.createMultiBody(
        baseMass=0,
        baseCollisionShapeIndex=shape,
        basePosition=y_up_to_bullet(position_m),
        baseOrientation=_quat_from_scene_euler(rotation_deg),
    )
    p.changeDynamics(body_id, -1, lateralFriction=friction)
    return body_id


def _spawn_body(body: SimBodyInput, kind: str, cid: int) -> tuple[int, list[int]]:
    pos = y_up_to_bullet(body.position_m)
    orn = _quat_from_scene_euler(body.rotation_deg)
    mass = _mass_kg(body)
    if body.kind == "robotic-arm" and body.robotic_arm:
        return _spawn_arm(body, pos, orn)

    body_id = p.createMultiBody(
        baseMass=0 if body.is_static else mass,
        baseCollisionShapeIndex=cid,
        basePosition=pos,
        baseOrientation=orn,
    )
    p.changeDynamics(
        body_id,
        -1,
        lateralFriction=body.friction,
        restitution=body.restitution,
        linearDamping=0.04,
        angularDamping=0.04,
    )
    if not body.is_static:
        vel = y_up_to_bullet(body.initial_velocity_mps)
        if kind == "trajectory" and vel == (0.0, 0.0, 0.0):
            vel = y_up_to_bullet((0.6, 0.0, 0.0))
        p.resetBaseVelocity(body_id, linearVelocity=list(vel))
    return body_id, []


def _spawn_arm(body: SimBodyInput, pos: tuple[float, float, float], orn: list[float]) -> tuple[int, list[int]]:
    spec = body.robotic_arm
    assert spec is not None
    lengths = spec.link_lengths_m or [0.10, 0.10, 0.09]
    masses = spec.link_masses_kg or [max(0.2, length * 2.5) for length in lengths]
    n = max(1, min(8, len(lengths)))
    lengths = lengths[:n]
    masses = (masses + [0.4] * n)[:n]
    start = spec.joint_angles_deg or [0.0] * n
    start = (start + [0.0] * n)[:n]

    base_shape = p.createCollisionShape(p.GEOM_CYLINDER, radius=0.06, height=0.08)
    link_shapes = [
        p.createCollisionShape(p.GEOM_CAPSULE, radius=0.018, height=max(0.04, length * 0.85))
        for length in lengths
    ]
    link_positions = []
    link_orientations = []
    parent = []
    joint_types = []
    joint_axis = []
    inertial = []
    for index, length in enumerate(lengths):
        parent.append(index - 1)
        joint_types.append(p.JOINT_REVOLUTE)
        joint_axis.append([0, 1, 0])
        offset = length if index else 0.05 + length / 2
        link_positions.append([0, 0, offset if index == 0 else length])
        link_orientations.append([0, 0, 0, 1])
        inertial.append([0, 0, 0])

    arm_id = p.createMultiBody(
        baseMass=max(1.0, body.mass_kg or 2.0),
        baseCollisionShapeIndex=base_shape,
        basePosition=pos,
        baseOrientation=orn,
        linkMasses=masses,
        linkCollisionShapeIndices=link_shapes,
        linkVisualShapeIndices=[-1] * n,
        linkPositions=link_positions,
        linkOrientations=link_orientations,
        linkInertialFramePositions=inertial,
        linkInertialFrameOrientations=[[0, 0, 0, 1]] * n,
        linkParentIndices=parent,
        linkJointTypes=joint_types,
        linkJointAxis=joint_axis,
    )
    p.changeDynamics(arm_id, -1, lateralFriction=body.friction)
    for i in range(n):
        p.resetJointState(arm_id, i, math.radians(start[i]))
        p.changeDynamics(arm_id, i, lateralFriction=body.friction)
        p.setJointMotorControl2(
            arm_id,
            i,
            p.POSITION_CONTROL,
            targetPosition=math.radians(start[i]),
            force=80,
            maxVelocity=1.6,
        )
    return arm_id, list(range(n))


def _joint_targets(body: SimBodyInput, kind: str, progress: float) -> list[float] | None:
    if not body.robotic_arm:
        return None
    start = body.robotic_arm.joint_angles_deg or []
    if kind == "joint-sweep":
        return [
            angle + math.sin(progress * math.pi * 2 + index) * 35.0
            for index, angle in enumerate(start)
        ]
    if body.robotic_arm.target_angles_deg:
        start_pad = start + [0.0] * len(body.robotic_arm.target_angles_deg)
        return [
            start_pad[i] + (target - start_pad[i]) * progress
            for i, target in enumerate(body.robotic_arm.target_angles_deg)
        ]
    return start


def _ray_sensor(body_id: int) -> dict[str, Any]:
    pos, orn = p.getBasePositionAndOrientation(body_id)
    forward = p.multiplyTransforms(pos, orn, [0.6, 0, 0], [0, 0, 0, 1])[0]
    hit = p.rayTest(pos, forward)[0]
    hit_uid = int(hit[0])
    return {
        "origin_m": bullet_to_y_up(pos),
        "hit": hit_uid >= 0,
        "hit_uid": hit_uid,
        "distance_m": float(hit[2]) * 0.6 if hit_uid >= 0 else None,
    }


def run_physics_simulation(request: SimulationRunRequest) -> SimulationRunResult:
    if PYBULLET_AVAILABLE:
        return _run_pybullet_internal(request)
    if MUJOCO_AVAILABLE:
        return run_mujoco_simulation(request)
    raise RuntimeError("No physics engine is installed. Install pybullet or mujoco.")


def run_pybullet_simulation(request: SimulationRunRequest) -> SimulationRunResult:
    return run_physics_simulation(request)


def _run_pybullet_internal(request: SimulationRunRequest) -> SimulationRunResult:
    if not PYBULLET_AVAILABLE:
        raise RuntimeError("PyBullet is not installed. Install it with: pip install pybullet")

    kind = request.kind or request.test_name
    client = p.connect(p.DIRECT)
    try:
        p.setAdditionalSearchPath(pybullet_data.getDataPath())
        gravity = y_up_to_bullet(request.environment.gravity)
        p.setGravity(*gravity)
        p.setTimeStep(request.time_step_s)
        p.setPhysicsEngineParameter(numSubSteps=2, enableConeFriction=1)

        if request.environment.has_ground_plane:
            ground = p.loadURDF("plane.urdf")
            p.resetBasePositionAndOrientation(
                ground,
                y_up_to_bullet((0.0, request.environment.ground_y_m, 0.0)),
                [0, 0, 0, 1],
            )
            p.changeDynamics(ground, -1, lateralFriction=request.environment.ground_friction)

        obstacle_ids: dict[int, str] = {}
        for obstacle in request.environment.obstacles:
            oid = _add_static_box(
                obstacle.position_m,
                obstacle.size_m,
                obstacle.rotation_deg,
                obstacle.friction,
            )
            obstacle_ids[oid] = obstacle.id

        body_map: dict[int, SimBodyInput] = {}
        joints: dict[int, list[int]] = {}
        for body in request.bodies:
            cid = _create_shape(body.kind, body.size_m, body.radius_m)
            bid, joint_indices = _spawn_body(body, kind, cid)
            body_map[bid] = body
            joints[bid] = joint_indices

        id_lookup = {bid: spec.id for bid, spec in body_map.items()}
        id_lookup.update(obstacle_ids)
        id_lookup[-1] = "ground"

        sample_every = max(1, int(round((1.0 / request.sample_fps) / request.time_step_s)))
        total_steps = max(1, int(round(request.duration_s / request.time_step_s)))
        frames: list[SimulationFrame] = []
        collisions: list[CollisionEventRecord] = []
        seen_contacts: set[tuple[str, str, int]] = set()
        min_y = {spec.id: spec.position_m[1] for spec in request.bodies}
        max_speed = {spec.id: 0.0 for spec in request.bodies}
        collision_count = {spec.id: 0 for spec in request.bodies}
        notes: list[str] = []
        warnings: list[str] = []

        def capture_frame(step: int) -> SimulationFrame:
            time_s = step * request.time_step_s
            states: list[BodyFrameState] = []
            contacts = p.getContactPoints()
            for bid, spec in body_map.items():
                pos, orn = p.getBasePositionAndOrientation(bid)
                lin, ang = p.getBaseVelocity(bid)
                scene_pos = bullet_to_y_up(pos)
                scene_vel = bullet_to_y_up(lin)
                speed = math.sqrt(sum(v * v for v in scene_vel))
                min_y[spec.id] = min(min_y[spec.id], scene_pos[1])
                max_speed[spec.id] = max(max_speed[spec.id], speed)
                joint_angles = None
                if joints[bid]:
                    joint_angles = [
                        math.degrees(p.getJointState(bid, j)[0]) for j in joints[bid]
                    ]
                accel = (0.0, 0.0, 0.0)
                if frames:
                    prev = next((b for b in frames[-1].bodies if b.id == spec.id), None)
                    if prev:
                        dt = max(request.time_step_s, time_s - frames[-1].time_s)
                        accel = tuple(
                            (scene_vel[i] - prev.linear_velocity_mps[i]) / dt for i in range(3)
                        )  # type: ignore[assignment]
                states.append(
                    BodyFrameState(
                        id=spec.id,
                        position_m=scene_pos,
                        rotation_deg=_scene_euler_from_quat(list(orn)),
                        linear_velocity_mps=scene_vel,
                        speed_mps=speed,
                        acceleration_mps2=accel,  # type: ignore[arg-type]
                        joint_angles_deg=joint_angles,
                    )
                )
            bucket = int(time_s * 20)
            for contact in contacts:
                a = id_lookup.get(contact[1], str(contact[1]))
                b = id_lookup.get(contact[2], str(contact[2]))
                key = (min(a, b), max(a, b), bucket)
                if key in seen_contacts:
                    continue
                seen_contacts.add(key)
                point = bullet_to_y_up(contact[5])
                collisions.append(
                    CollisionEventRecord(
                        time_s=time_s,
                        body_a=a,
                        body_b=b,
                        contact_point_m=point,
                        penetration_m=float(contact[8]),
                        normal_force_n=abs(float(contact[9])),
                    )
                )
                if a in collision_count:
                    collision_count[a] += 1
                if b in collision_count:
                    collision_count[b] += 1
            return SimulationFrame(time_s=time_s, bodies=states, active_contacts=len(contacts))

        frames.append(capture_frame(0))
        for step in range(1, total_steps + 1):
            progress = step / total_steps
            for bid, spec in body_map.items():
                targets = _joint_targets(spec, kind, progress)
                if targets and joints[bid]:
                    for joint_index, angle in zip(joints[bid], targets, strict=False):
                        p.setJointMotorControl2(
                            bid,
                            joint_index,
                            p.POSITION_CONTROL,
                            targetPosition=math.radians(angle),
                            force=spec.robotic_arm.kp if spec.robotic_arm else 60,
                            maxVelocity=1.8,
                        )
            p.stepSimulation()
            if step % sample_every == 0 or step == total_steps:
                frames.append(capture_frame(step))

        sensor_notes = []
        for bid, spec in body_map.items():
            if spec.kind in {"robotic-arm", "box"}:
                reading = _ray_sensor(bid)
                sensor_notes.append(
                    f"Ray sensor on {spec.name}: hit={reading['hit']} distance={reading['distance_m']}"
                )
        notes.extend(sensor_notes)

        summaries: list[BodySummaryMetrics] = []
        for spec in request.bodies:
            final = next((b for b in frames[-1].bodies if b.id == spec.id), None)
            initial = spec.position_m
            final_pos = final.position_m if final else initial
            disp = math.sqrt(sum((final_pos[i] - initial[i]) ** 2 for i in range(3)))
            settled = (final.speed_mps if final else 1.0) < 0.15
            summaries.append(
                BodySummaryMetrics(
                    id=spec.id,
                    name=spec.name,
                    is_static=spec.is_static,
                    initial_position_m=initial,
                    final_position_m=final_pos,
                    min_y_m=min_y[spec.id],
                    max_speed_mps=max_speed[spec.id],
                    displacement_m=disp,
                    collision_count=collision_count[spec.id],
                    settled=settled,
                )
            )

        non_ground_collisions = [
            c for c in collisions if c.body_a != "ground" and c.body_b != "ground"
        ]
        unstable = any(not s.settled and not s.is_static for s in summaries)
        if non_ground_collisions:
            stability = "collision-detected"
        elif unstable:
            stability = "unstable"
        else:
            stability = "stable"
        if unstable:
            warnings.append("One or more dynamic bodies had not settled by the end of the run.")
        if non_ground_collisions:
            warnings.append(f"{len(non_ground_collisions)} non-ground contact events were recorded.")
        notes.append("States recorded from PyBullet DIRECT mode rigid-body stepping.")
        notes.append("Coordinate conversion: scene Y-up ↔ PyBullet Z-up; units are metres.")

        return SimulationRunResult(
            simulation_id=str(uuid4()),
            engine="PyBullet",
            engine_version=str(PYBULLET_VERSION),
            status="completed",
            project_name=request.project_name,
            test_name=request.test_name,
            created_at_iso=datetime.now(timezone.utc).isoformat(),
            duration_s=request.duration_s,
            time_step_s=request.time_step_s,
            total_steps=total_steps,
            sample_fps=request.sample_fps,
            frames=frames,
            collisions=collisions,
            body_summaries=summaries,
            warnings=warnings,
            stability_status=stability,  # type: ignore[arg-type]
            notes=notes,
        )
    finally:
        p.disconnect(client)


def scene_objects_to_request(
    objects: list[dict[str, Any]],
    environment: dict[str, Any],
    *,
    kind: str = "gravity-drop",
    duration_s: float = 3.0,
    project_name: str = "SimuForge Prototype",
) -> SimulationRunRequest:
    bodies: list[SimBodyInput] = []
    for obj in objects:
        if not obj.get("visible", True):
            continue
        transform = obj.get("transform", {})
        position = transform.get("position", [0, 0.5, 0])
        rotation = transform.get("rotation", [0, 0, 0])
        scale = transform.get("scale", [1, 1, 1])
        dims = obj.get("dimensions", {})
        width = float(dims.get("width", 100)) / 1000.0 * abs(float(scale[0]))
        height = float(dims.get("height", 100)) / 1000.0 * abs(float(scale[1]))
        depth = float(dims.get("depth", 100)) / 1000.0 * abs(float(scale[2]))
        radius = float(dims.get("radius", 50)) / 1000.0 * abs(float(scale[0]))
        kind_name = obj.get("kind", "box")
        arm = obj.get("roboticArm") or obj.get("robotic_arm")
        robotic = None
        if arm:
            from ..schemas.simulation import RoboticArmSimSpec

            robotic = RoboticArmSimSpec(
                joint_angles_deg=list(arm.get("jointAngles") or arm.get("joint_angles_deg") or []),
                link_lengths_m=[float(v) / 1000.0 for v in (arm.get("linkLengths") or arm.get("link_lengths_m") or [])],
            )
        pos_m = (
            float(position[0]) * SCENE_TO_M,
            float(position[1]) * SCENE_TO_M,
            float(position[2]) * SCENE_TO_M,
        )
        bodies.append(
            SimBodyInput(
                id=str(obj.get("id", uuid4())),
                name=str(obj.get("name", "Body")),
                kind=kind_name if kind_name in {
                    "box", "cylinder", "sphere", "cone", "torus", "capsule",
                    "plane", "beam", "shaft", "gear", "robotic-arm", "vehicle",
                } else "box",
                is_static=bool(obj.get("locked") or obj.get("role") == "environment"),
                mass_kg=float(obj.get("massKg") or obj.get("mass_kg") or 0.0),
                friction=float(obj.get("friction") or 0.6),
                restitution=float(obj.get("restitution") or 0.2),
                position_m=pos_m,
                rotation_deg=(float(rotation[0]), float(rotation[1]), float(rotation[2])),
                size_m=(max(0.02, width), max(0.02, height), max(0.02, depth)),
                radius_m=max(0.01, radius),
                initial_velocity_mps=(0.0, 0.0, 0.0),
                conveyor_speed_mps=float(obj.get("conveyorSpeedMps") or obj.get("conveyor_speed_mps") or 0.0),
                sensor_range_m=float(obj.get("sensorRangeM") or obj.get("sensor_range_m") or 2.0),
                robotic_arm=robotic,
            )
        )
    if not bodies:
        raise ValueError("At least one visible object is required to simulate.")

    obstacles = []
    from ..schemas.simulation import EnvironmentObstacleInput

    for obs in environment.get("obstacles", []):
        pos = obs.get("position") or obs.get("position_m") or [0, 0, 0]
        rot = obs.get("rotation") or obs.get("rotation_deg") or [0, 0, 0]
        size = obs.get("size") or obs.get("size_m") or [0.4, 0.4, 0.4]
        obstacles.append(
            EnvironmentObstacleInput(
                id=str(obs.get("id", uuid4())),
                name=str(obs.get("name", "Obstacle")),
                shape=obs.get("shape", "box"),
                position_m=(float(pos[0]), float(pos[1]), float(pos[2])),
                rotation_deg=(float(rot[0]), float(rot[1]), float(rot[2])),
                size_m=(float(size[0]), float(size[1]), float(size[2])),
                friction=float(obs.get("friction") or 0.7),
            )
        )
    gravity = environment.get("gravity") or [0.0, -9.81, 0.0]
    env = EnvironmentConfigInput(
        preset_id=str(environment.get("presetId") or environment.get("preset_id") or "custom"),
        gravity=(float(gravity[0]), float(gravity[1]), float(gravity[2])),
        has_ground_plane=bool(environment.get("hasGroundPlane", environment.get("has_ground_plane", True))),
        ground_y_m=float(environment.get("ground_y_m") or 0.0),
        ground_friction=float(environment.get("groundFriction") or environment.get("ground_friction") or 0.75),
        bounds_half_extent_m=float(environment.get("environmentSize") or environment.get("bounds_half_extent_m") or 8) / 2,
        obstacles=obstacles,
    )
    return SimulationRunRequest(
        project_name=project_name,
        test_name=kind,
        kind=kind,
        duration_s=duration_s,
        bodies=bodies,
        environment=env,
    )
