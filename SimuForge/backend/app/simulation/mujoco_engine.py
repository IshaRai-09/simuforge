from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4
from xml.sax.saxutils import escape

import numpy as np

from ..schemas.simulation import (
    BodyFrameState,
    BodySummaryMetrics,
    CollisionEventRecord,
    SimBodyInput,
    SimulationFrame,
    SimulationRunRequest,
    SimulationRunResult,
)
from .presets import REFERENCE_MATERIALS

try:
    import mujoco

    MUJOCO_AVAILABLE = True
    MUJOCO_VERSION = getattr(mujoco, "__version__", "unknown")
except Exception:  # pragma: no cover
    mujoco = None  # type: ignore
    MUJOCO_AVAILABLE = False
    MUJOCO_VERSION = "unavailable"


def _y_up_to_z_up(vec: tuple[float, float, float] | list[float]) -> tuple[float, float, float]:
    return (float(vec[0]), float(vec[2]), float(vec[1]))


def _z_up_to_y_up(vec: tuple[float, float, float] | list[float] | np.ndarray) -> tuple[float, float, float]:
    return (float(vec[0]), float(vec[2]), float(vec[1]))


def _quat_from_scene_euler_deg(rotation_deg: tuple[float, float, float]) -> tuple[float, float, float, float]:
    # Scene Euler (rx, ry, rz) in Y-up -> MuJoCo Z-up (rx, rz, ry), returns (w, x, y, z)
    rx, ry, rz = (math.radians(v) for v in rotation_deg)
    # Build Z-up Euler XYZ -> quaternion
    cx, sx = math.cos(rx / 2), math.sin(rx / 2)
    cy, sy = math.cos(rz / 2), math.sin(rz / 2)
    cz, sz = math.cos(ry / 2), math.sin(ry / 2)
    w = cx * cy * cz - sx * sy * sz
    x = sx * cy * cz + cx * sy * sz
    y = cx * sy * cz - sx * cy * sz
    z = cx * cy * sz + sx * sy * cz
    return (w, x, y, z)


def _scene_euler_deg_from_quat(quat_wxyz: np.ndarray | list[float]) -> tuple[float, float, float]:
    w, x, y, z = float(quat_wxyz[0]), float(quat_wxyz[1]), float(quat_wxyz[2]), float(quat_wxyz[3])
    sinr_cosp = 2.0 * (w * x + y * z)
    cosr_cosp = 1.0 - 2.0 * (x * x + y * y)
    rx = math.atan2(sinr_cosp, cosr_cosp)

    sinp = 2.0 * (w * y - z * x)
    if abs(sinp) >= 1.0:
        ry_zup = math.copysign(math.pi / 2, sinp)
    else:
        ry_zup = math.asin(sinp)

    siny_cosp = 2.0 * (w * z + x * y)
    cosy_cosp = 1.0 - 2.0 * (y * y + z * z)
    rz_zup = math.atan2(siny_cosp, cosy_cosp)

    return (math.degrees(rx), math.degrees(rz_zup), math.degrees(ry_zup))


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
    return max(1e-6, w * h * d)


def _mass_kg(body: SimBodyInput) -> float:
    if body.is_static:
        return 0.0
    if body.mass_kg and body.mass_kg > 0:
        return min(100000.0, max(0.01, body.mass_kg))
    density = float(_material("Aluminium")["density_kg_m3"])
    return min(100000.0, max(0.01, density * _volume_m3(body)))


def _geom_xml(kind: str, size_m: tuple[float, float, float], radius_m: float, mass: float, friction: float, restitution: float, name: str) -> str:
    w, h, d = size_m
    hx, hy, hz = max(0.005, w / 2), max(0.005, d / 2), max(0.005, h / 2)
    r = max(0.01, radius_m)
    # MuJoCo restitution approximation via solref damping/stiffness
    damping_ratio = max(0.05, min(1.0, 1.0 - restitution * 0.85))
    solref = f"0.008 {damping_ratio:.3f}"
    fric = f"{max(0.01, friction):.3f} 0.005 0.0001"
    mass_attr = f' mass="{mass:.4f}"' if mass > 0 else ""

    if kind == "sphere":
        return f'<geom name="{escape(name)}" type="sphere" size="{r:.4f}"{mass_attr} friction="{fric}" solref="{solref}"/>'
    if kind in {"cylinder", "shaft", "gear", "cone"}:
        return f'<geom name="{escape(name)}" type="cylinder" size="{r:.4f} {hz:.4f}"{mass_attr} friction="{fric}" solref="{solref}"/>'
    if kind == "capsule":
        half_len = max(0.01, hz - r)
        return f'<geom name="{escape(name)}" type="capsule" size="{r:.4f} {half_len:.4f}"{mass_attr} friction="{fric}" solref="{solref}"/>'
    if kind == "torus":
        return f'<geom name="{escape(name)}" type="cylinder" size="{max(0.02, r):.4f} {max(0.01, min(hz, r * 0.25)):.4f}"{mass_attr} friction="{fric}" solref="{solref}"/>'
    if kind == "plane":
        return f'<geom name="{escape(name)}" type="box" size="{max(0.2, hx):.4f} {max(0.2, hy):.4f} 0.01"{mass_attr} friction="{fric}" solref="{solref}"/>'
    return f'<geom name="{escape(name)}" type="box" size="{hx:.4f} {hy:.4f} {hz:.4f}"{mass_attr} friction="{fric}" solref="{solref}"/>'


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


def run_mujoco_simulation(request: SimulationRunRequest) -> SimulationRunResult:
    if not MUJOCO_AVAILABLE:
        raise RuntimeError("MuJoCo is not installed.")

    kind = request.kind or request.test_name
    gx, gy, gz = _y_up_to_z_up(request.environment.gravity)
    dt = request.time_step_s

    world_parts: list[str] = []
    actuator_parts: list[str] = []

    if request.environment.has_ground_plane:
        g_fric = f"{max(0.01, request.environment.ground_friction):.3f} 0.005 0.0001"
        world_parts.append(
            f'<geom name="ground" type="plane" pos="0 0 {request.environment.ground_y_m:.4f}" '
            f'size="20 20 0.1" friction="{g_fric}" solref="0.005 1.0"/>'
        )

    geom_owner: dict[str, str] = {"ground": "ground"}

    for idx, obs in enumerate(request.environment.obstacles):
        ox, oy, oz = _y_up_to_z_up(obs.position_m)
        ow, oh, od = obs.size_m
        quat = _quat_from_scene_euler_deg(obs.rotation_deg)
        gname = f"obs_geom_{idx}"
        geom_owner[gname] = obs.id
        fric = f"{max(0.01, obs.friction):.3f} 0.005 0.0001"
        if obs.shape == "sphere":
            r = max(0.02, max(ow, oh, od) / 2)
            world_parts.append(
                f'<geom name="{gname}" type="sphere" pos="{ox:.4f} {oy:.4f} {oz:.4f}" '
                f'quat="{quat[0]:.5f} {quat[1]:.5f} {quat[2]:.5f} {quat[3]:.5f}" '
                f'size="{r:.4f}" friction="{fric}"/>'
            )
        elif obs.shape == "cylinder":
            r = max(0.02, ow / 2)
            hz = max(0.02, oh / 2)
            world_parts.append(
                f'<geom name="{gname}" type="cylinder" pos="{ox:.4f} {oy:.4f} {oz:.4f}" '
                f'quat="{quat[0]:.5f} {quat[1]:.5f} {quat[2]:.5f} {quat[3]:.5f}" '
                f'size="{r:.4f} {hz:.4f}" friction="{fric}"/>'
            )
        else:
            hx, hy, hz = max(0.01, ow / 2), max(0.01, od / 2), max(0.01, oh / 2)
            world_parts.append(
                f'<geom name="{gname}" type="box" pos="{ox:.4f} {oy:.4f} {oz:.4f}" '
                f'quat="{quat[0]:.5f} {quat[1]:.5f} {quat[2]:.5f} {quat[3]:.5f}" '
                f'size="{hx:.4f} {hy:.4f} {hz:.4f}" friction="{fric}"/>'
            )

    body_meta: list[dict[str, Any]] = []

    for b_idx, body in enumerate(request.bodies):
        bx, by, bz = _y_up_to_z_up(body.position_m)
        quat = _quat_from_scene_euler_deg(body.rotation_deg)
        bname = f"body_{b_idx}"
        mass = _mass_kg(body)

        if body.kind == "robotic-arm" and body.robotic_arm:
            spec = body.robotic_arm
            lengths = spec.link_lengths_m or [0.10, 0.10, 0.09]
            masses = spec.link_masses_kg or [max(0.2, length * 2.5) for length in lengths]
            n = max(1, min(8, len(lengths)))
            lengths = lengths[:n]
            masses = (masses + [0.4] * n)[:n]
            start = (spec.joint_angles_deg or [0.0] * n) + [0.0] * n
            start = start[:n]

            base_geom = f'<geom name="{bname}_base_g" type="cylinder" size="0.06 0.04" mass="{max(1.0, mass):.3f}" friction="{body.friction:.3f} 0.005 0.0001"/>'
            # Nest links recursively
            inner = ""
            for j_idx in range(n - 1, -1, -1):
                length = max(0.04, lengths[j_idx])
                jname = f"{bname}_joint_{j_idx}"
                lname = f"{bname}_link_{j_idx}"
                lgname = f"{bname}_link_g_{j_idx}"
                geom_owner[lgname] = body.id
                offset_z = 0.05 if j_idx == 0 else lengths[j_idx - 1]
                inner = (
                    f'<body name="{lname}" pos="0 0 {offset_z:.4f}">'
                    f'<joint name="{jname}" type="hinge" axis="0 1 0" range="-180 180" damping="1.2"/>'
                    f'<geom name="{lgname}" type="capsule" fromto="0 0 0 0 0 {length:.4f}" size="0.018" mass="{masses[j_idx]:.3f}" friction="{body.friction:.3f} 0.005 0.0001"/>'
                    f'{inner}'
                    f'</body>'
                )
                kp = spec.kp if spec.kp else 60.0
                actuator_parts.append(
                    f'<position name="{bname}_act_{j_idx}" joint="{jname}" kp="{kp:.2f}" ctrlrange="-3.1416 3.1416"/>'
                )

            geom_owner[f"{bname}_base_g"] = body.id
            free_tag = "" if body.is_static else f'<freejoint name="{bname}_free"/>'
            world_parts.append(
                f'<body name="{bname}" pos="{bx:.4f} {by:.4f} {bz:.4f}" '
                f'quat="{quat[0]:.5f} {quat[1]:.5f} {quat[2]:.5f} {quat[3]:.5f}">'
                f'{free_tag}{base_geom}{inner}</body>'
            )
            body_meta.append(
                {
                    "spec": body,
                    "bname": bname,
                    "free_joint": None if body.is_static else f"{bname}_free",
                    "hinge_joints": [f"{bname}_joint_{j}" for j in range(n)],
                    "actuators": [f"{bname}_act_{j}" for j in range(n)],
                    "start_angles_deg": start,
                }
            )
        elif body.kind == "vehicle":
            w, h, d = body.size_m
            hx, hy, hz = max(0.08, w / 2), max(0.05, d / 2), max(0.03, h * 0.3)
            wheel_r = max(0.035, min(hx * 0.35, hz * 1.1))
            wheel_w = max(0.015, hy * 0.22)
            chassis_mass = max(2.0, mass)
            wheel_mass = max(0.25, chassis_mass * 0.08)
            gname = f"{bname}_chassis_g"
            geom_owner[gname] = body.id
            chassis_geom = (
                f'<geom name="{gname}" type="box" size="{hx:.4f} {hy:.4f} {hz:.4f}" '
                f'mass="{chassis_mass:.3f}" friction="{body.friction:.3f} 0.005 0.0001"/>'
            )
            wheel_specs = [
                ("fl", hx * 0.65, hy + wheel_w * 0.6, True),
                ("fr", hx * 0.65, -(hy + wheel_w * 0.6), True),
                ("rl", -hx * 0.65, hy + wheel_w * 0.6, False),
                ("rr", -hx * 0.65, -(hy + wheel_w * 0.6), False),
            ]
            wheels_xml = []
            wheel_acts = []
            steer_acts = []
            for wlabel, wx, wy, is_front in wheel_specs:
                wg = f"{bname}_{wlabel}_g"
                geom_owner[wg] = body.id
                spin_j = f"{bname}_{wlabel}_spin"
                steer_tag = ""
                if is_front:
                    steer_j = f"{bname}_{wlabel}_steer"
                    steer_act = f"{bname}_{wlabel}_steer_act"
                    steer_tag = f'<joint name="{steer_j}" type="hinge" axis="0 0 1" range="-35 35" damping="0.8"/>'
                    actuator_parts.append(
                        f'<position name="{steer_act}" joint="{steer_j}" kp="20" ctrlrange="-0.6 0.6"/>'
                    )
                    steer_acts.append(steer_act)
                drive_act = f"{bname}_{wlabel}_drive"
                actuator_parts.append(
                    f'<velocity name="{drive_act}" joint="{spin_j}" kv="4.0" ctrlrange="-25 25"/>'
                )
                wheel_acts.append(drive_act)
                wheels_xml.append(
                    f'<body name="{bname}_{wlabel}" pos="{wx:.4f} {wy:.4f} {-hz * 0.6:.4f}">'
                    f'{steer_tag}'
                    f'<joint name="{spin_j}" type="hinge" axis="0 1 0" damping="0.1"/>'
                    f'<geom name="{wg}" type="cylinder" size="{wheel_r:.4f} {wheel_w:.4f}" euler="90 0 0" '
                    f'mass="{wheel_mass:.3f}" friction="{max(0.9, body.friction):.3f} 0.01 0.001"/>'
                    f'</body>'
                )
            free_tag = "" if body.is_static else f'<freejoint name="{bname}_free"/>'
            world_parts.append(
                f'<body name="{bname}" pos="{bx:.4f} {by:.4f} {bz:.4f}" '
                f'quat="{quat[0]:.5f} {quat[1]:.5f} {quat[2]:.5f} {quat[3]:.5f}">'
                f'{free_tag}{chassis_geom}{"".join(wheels_xml)}</body>'
            )
            body_meta.append(
                {
                    "spec": body,
                    "bname": bname,
                    "free_joint": None if body.is_static else f"{bname}_free",
                    "hinge_joints": [],
                    "actuators": [],
                    "wheel_actuators": wheel_acts,
                    "steer_actuators": steer_acts,
                    "start_angles_deg": [],
                }
            )
        else:
            gname = f"{bname}_g"
            geom_owner[gname] = body.id
            geom = _geom_xml(
                body.kind,
                body.size_m,
                body.radius_m,
                max(0.01, mass) if not body.is_static else 0.0,
                body.friction,
                body.restitution,
                gname,
            )
            free_tag = "" if body.is_static else f'<freejoint name="{bname}_free"/>'
            world_parts.append(
                f'<body name="{bname}" pos="{bx:.4f} {by:.4f} {bz:.4f}" '
                f'quat="{quat[0]:.5f} {quat[1]:.5f} {quat[2]:.5f} {quat[3]:.5f}">'
                f'{free_tag}{geom}</body>'
            )
            body_meta.append(
                {
                    "spec": body,
                    "bname": bname,
                    "free_joint": None if body.is_static else f"{bname}_free",
                    "hinge_joints": [],
                    "actuators": [],
                    "start_angles_deg": [],
                }
            )

    act_block = f"<actuator>{''.join(actuator_parts)}</actuator>" if actuator_parts else ""
    xml = (
        f'<mujoco model="simuforge">'
        f'<option timestep="{dt:.5f}" gravity="{gx:.4f} {gy:.4f} {gz:.4f}" integrator="implicitfast"/>'
        f'<worldbody>{"".join(world_parts)}</worldbody>'
        f'{act_block}'
        f'</mujoco>'
    )

    model = mujoco.MjModel.from_xml_string(xml)
    data = mujoco.MjData(model)

    # Set initial velocities and joint angles
    for meta in body_meta:
        spec: SimBodyInput = meta["spec"]
        if meta["free_joint"]:
            j_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, meta["free_joint"])
            dof_adr = int(model.jnt_dofadr[j_id])
            vel = _y_up_to_z_up(spec.initial_velocity_mps)
            if kind == "trajectory" and vel == (0.0, 0.0, 0.0):
                vel = _y_up_to_z_up((0.6, 0.0, 0.0))
            elif kind == "rolling" and vel == (0.0, 0.0, 0.0):
                vel = _y_up_to_z_up((1.1, 0.0, 0.0))
            data.qvel[dof_adr : dof_adr + 3] = vel
        for j_idx, jname in enumerate(meta["hinge_joints"]):
            j_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, jname)
            qpos_adr = int(model.jnt_qposadr[j_id])
            rad = math.radians(meta["start_angles_deg"][j_idx])
            data.qpos[qpos_adr] = rad
            act_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_ACTUATOR, meta["actuators"][j_idx])
            data.ctrl[act_id] = rad

    mujoco.mj_forward(model, data)

    sample_every = max(1, int(round((1.0 / request.sample_fps) / dt)))
    total_steps = max(1, int(round(request.duration_s / dt)))
    frames: list[SimulationFrame] = []
    collisions: list[CollisionEventRecord] = []
    seen_contacts: set[tuple[str, str, int]] = set()
    min_y = {spec.id: spec.position_m[1] for spec in request.bodies}
    max_speed = {spec.id: 0.0 for spec in request.bodies}
    collision_count = {spec.id: 0 for spec in request.bodies}
    notes: list[str] = []
    warnings: list[str] = []

    def capture_frame(step: int) -> SimulationFrame:
        time_s = step * dt
        states: list[BodyFrameState] = []
        for meta in body_meta:
            spec = meta["spec"]
            bid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, meta["bname"])
            pos_zup = data.xpos[bid]
            quat_wxyz = data.xquat[bid]
            scene_pos = _z_up_to_y_up(pos_zup)
            if meta["free_joint"]:
                j_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, meta["free_joint"])
                dof_adr = int(model.jnt_dofadr[j_id])
                scene_vel = _z_up_to_y_up(data.qvel[dof_adr : dof_adr + 3])
            else:
                scene_vel = (0.0, 0.0, 0.0)
            speed = math.sqrt(sum(v * v for v in scene_vel))
            min_y[spec.id] = min(min_y[spec.id], scene_pos[1])
            max_speed[spec.id] = max(max_speed[spec.id], speed)

            joint_angles = None
            if meta["hinge_joints"]:
                joint_angles = []
                for jname in meta["hinge_joints"]:
                    j_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, jname)
                    joint_angles.append(math.degrees(float(data.qpos[int(model.jnt_qposadr[j_id])])))

            accel = (0.0, 0.0, 0.0)
            if frames:
                prev = next((b for b in frames[-1].bodies if b.id == spec.id), None)
                if prev:
                    step_dt = max(dt, time_s - frames[-1].time_s)
                    accel = tuple((scene_vel[i] - prev.linear_velocity_mps[i]) / step_dt for i in range(3))  # type: ignore[assignment]

            sensor_dist = None
            if spec.kind in {"vehicle", "robotic-arm", "box"}:
                pnt = np.array(data.xpos[bid], dtype=np.float64)
                vec = np.array([1.0, 0.0, 0.0], dtype=np.float64)
                geomid = np.array([-1], dtype=np.int32)
                dist = float(mujoco.mj_ray(model, data, pnt, vec, None, 1, bid, geomid))
                if 0.0 <= dist <= spec.sensor_range_m:
                    sensor_dist = round(dist, 4)

            states.append(
                BodyFrameState(
                    id=spec.id,
                    position_m=scene_pos,
                    rotation_deg=_scene_euler_deg_from_quat(quat_wxyz),
                    linear_velocity_mps=scene_vel,
                    speed_mps=speed,
                    acceleration_mps2=accel,  # type: ignore[arg-type]
                    joint_angles_deg=joint_angles,
                    sensor_distance_m=sensor_dist,
                )
            )

        bucket = int(time_s * 20)
        ncon = int(data.ncon)
        for c_idx in range(ncon):
            con = data.contact[c_idx]
            g1 = mujoco.mj_id2name(model, mujoco.mjtObj.mjOBJ_GEOM, int(con.geom1)) or str(con.geom1)
            g2 = mujoco.mj_id2name(model, mujoco.mjtObj.mjOBJ_GEOM, int(con.geom2)) or str(con.geom2)
            a = geom_owner.get(g1, g1)
            b = geom_owner.get(g2, g2)
            if a == b:
                continue
            key = (min(a, b), max(a, b), bucket)
            if key in seen_contacts:
                continue
            seen_contacts.add(key)
            force = np.zeros(6, dtype=np.float64)
            mujoco.mj_contactForce(model, data, c_idx, force)
            point = _z_up_to_y_up(con.pos)
            collisions.append(
                CollisionEventRecord(
                    time_s=time_s,
                    body_a=a,
                    body_b=b,
                    contact_point_m=point,
                    penetration_m=float(con.dist),
                    normal_force_n=abs(float(force[0])),
                )
            )
            if a in collision_count:
                collision_count[a] += 1
            if b in collision_count:
                collision_count[b] += 1

        return SimulationFrame(time_s=time_s, bodies=states, active_contacts=ncon)

    frames.append(capture_frame(0))
    for step in range(1, total_steps + 1):
        progress = step / total_steps
        for meta in body_meta:
            spec = meta["spec"]
            targets = _joint_targets(spec, kind, progress)
            if targets and meta["actuators"]:
                for j_idx, angle in enumerate(targets):
                    if j_idx < len(meta["actuators"]):
                        act_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_ACTUATOR, meta["actuators"][j_idx])
                        data.ctrl[act_id] = math.radians(angle)
            if meta.get("wheel_actuators"):
                # Drive forward for 70% of run, then brake to rest
                drive_rad_s = 10.0 if progress < 0.70 else 0.0
                steer_cmd = 0.08 * math.sin(progress * math.pi * 2) if kind in {"trajectory", "vehicle-navigation"} else 0.0
                if kind == "obstacle-avoidance":
                    bid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, meta["bname"])
                    pnt = np.array(data.xpos[bid], dtype=np.float64)
                    vec = np.array([1.0, 0.0, 0.0], dtype=np.float64)
                    geomid = np.array([-1], dtype=np.int32)
                    dist = float(mujoco.mj_ray(model, data, pnt, vec, None, 1, bid, geomid))
                    if 0.0 <= dist <= spec.sensor_range_m:
                        steer_cmd = 0.45
                for w_act in meta["wheel_actuators"]:
                    act_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_ACTUATOR, w_act)
                    data.ctrl[act_id] = drive_rad_s
                for s_act in meta.get("steer_actuators", []):
                    act_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_ACTUATOR, s_act)
                    data.ctrl[act_id] = steer_cmd
            if (kind == "conveyor" or spec.conveyor_speed_mps != 0.0) and meta["free_joint"] and not spec.is_static:
                conveyor_v = spec.conveyor_speed_mps if spec.conveyor_speed_mps != 0.0 else 0.45
                j_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, meta["free_joint"])
                dof_adr = int(model.jnt_dofadr[j_id])
                bid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, meta["bname"])
                if float(data.xpos[bid][2]) < 0.25:
                    data.qvel[dof_adr] = conveyor_v
        mujoco.mj_step(model, data)
        if step % sample_every == 0 or step == total_steps:
            frames.append(capture_frame(step))

    # Ray sensor check on robotic-arm and box bodies
    for meta in body_meta:
        spec = meta["spec"]
        if spec.kind in {"robotic-arm", "box"}:
            bid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, meta["bname"])
            pnt = np.array(data.xpos[bid], dtype=np.float64)
            vec = np.array([1.0, 0.0, 0.0], dtype=np.float64)
            geomid = np.array([-1], dtype=np.int32)
            dist = mujoco.mj_ray(model, data, pnt, vec, None, 1, bid, geomid)
            hit = dist >= 0 and dist <= 2.0
            notes.append(
                f"Ray sensor on {spec.name}: hit={hit} distance={round(float(dist), 4) if hit else None}"
            )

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

    dynamic_count = max(1, sum(1 for s in summaries if not s.is_static))
    settled_count = sum(1 for s in summaries if s.settled or s.is_static)
    stability_score = max(0.0, min(100.0, (settled_count / len(summaries)) * 100.0 - len(non_ground_collisions) * 12.0)) if summaries else 100.0
    _ = dynamic_count

    if unstable:
        warnings.append("One or more dynamic bodies had not settled by the end of the run.")
    if non_ground_collisions:
        warnings.append(f"{len(non_ground_collisions)} non-ground contact events were recorded.")
    notes.append(f"States recorded from MuJoCo {MUJOCO_VERSION} rigid-body stepping (implicitfast).")
    notes.append("Coordinate conversion: scene Y-up <-> MuJoCo Z-up; units are metres.")

    return SimulationRunResult(
        simulation_id=str(uuid4()),
        engine="MuJoCo",
        engine_version=str(MUJOCO_VERSION),
        status="completed",
        project_name=request.project_name,
        test_name=request.test_name,
        created_at_iso=datetime.now(timezone.utc).isoformat(),
        duration_s=request.duration_s,
        time_step_s=dt,
        total_steps=total_steps,
        sample_fps=request.sample_fps,
        frames=frames,
        collisions=collisions,
        body_summaries=summaries,
        warnings=warnings,
        stability_status=stability,  # type: ignore[arg-type]
        stability_score=round(stability_score, 1),
        notes=notes,
    )
