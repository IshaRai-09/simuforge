from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app
from app.simulation.engine import PHYSICS_AVAILABLE, run_physics_simulation, scene_objects_to_request

client = TestClient(app)


def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "engine" in data
    assert "database" in data


def test_project_crud(tmp_path, monkeypatch):
    monkeypatch.setenv("SIMUFORGE_DATA_DIR", str(tmp_path))
    payload = {"id": "p1", "name": "Beam Test", "versions": [], "simulationHistory": []}
    put = client.put("/api/projects/p1", json=payload)
    assert put.status_code == 200
    listed = client.get("/api/projects")
    assert listed.status_code == 200
    assert any(item["id"] == "p1" for item in listed.json())
    deleted = client.delete("/api/projects/p1")
    assert deleted.json()["deleted"] is True


def test_analysis_endpoint():
    response = client.post(
        "/api/analysis",
        json={
            "objects": [
                {
                    "id": "a",
                    "name": "A",
                    "visible": True,
                    "transform": {"position": [0, 0.5, 0], "scale": [1, 1, 1]},
                    "dimensions": {"width": 200, "height": 200, "depth": 200},
                },
                {
                    "id": "b",
                    "name": "B",
                    "visible": True,
                    "transform": {"position": [0.1, 0.5, 0], "scale": [1, 1, 1]},
                    "dimensions": {"width": 200, "height": 200, "depth": 200},
                },
            ],
            "environment": {"environmentSize": 8, "hasGroundPlane": True},
        },
    )
    assert response.status_code == 200
    assert any(item["type"] == "object-collision" for item in response.json())


def _box(height_scene: float = 2.0) -> dict:
    return {
        "id": "drop-box",
        "name": "Drop Box",
        "kind": "box",
        "visible": True,
        "locked": False,
        "transform": {"position": [0, height_scene, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]},
        "dimensions": {"width": 100, "height": 100, "depth": 100, "radius": 50},
        "massKg": 1.0,
        "friction": 0.6,
    }


def test_pybullet_gravity_drop():
    assert PHYSICS_AVAILABLE, "A physics engine (PyBullet or MuJoCo) must be installed for physics tests"
    request = scene_objects_to_request(
        [_box(3.0)],
        {"gravity": [0, -9.81, 0], "hasGroundPlane": True, "obstacles": [], "environmentSize": 8},
        kind="gravity-drop",
        duration_s=1.5,
    )
    result = run_physics_simulation(request)
    assert result.engine in {"PyBullet", "MuJoCo"}
    assert result.status == "completed"
    assert result.frames, "Frames must be recorded from the engine"
    summary = result.body_summaries[0]
    assert summary.min_y_m < summary.initial_position_m[1]
    assert summary.displacement_m > 0.05


def test_simulation_endpoint_records_frames():
    assert PHYSICS_AVAILABLE
    response = client.post(
        "/api/simulations",
        json={
            "objects": [_box(2.5)],
            "environment": {"gravity": [0, -9.81, 0], "hasGroundPlane": True, "obstacles": []},
            "kind": "gravity-drop",
            "durationS": 1.0,
        },
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert ("PyBullet" in data["engine"]) or ("MuJoCo" in data["engine"])
    assert data["frames"]
    assert data["bodyMetrics"]
    start_y = data["frames"][0]["bodies"][0]["position"][1]
    end_y = data["frames"][-1]["bodies"][0]["position"][1]
    assert end_y < start_y


def test_apply_fix_requires_approval():
    response = client.post(
        "/api/analysis/apply-fix",
        json={
            "objects": [_box()],
            "environment": {"gravity": [0, -9.81, 0], "hasGroundPlane": True, "obstacles": []},
            "approved": False,
            "finding": {
                "id": "x",
                "type": "stability",
                "severity": "medium",
                "objectIds": ["drop-box"],
                "title": "t",
                "problem": "p",
                "evidence": "e",
                "rootCause": "r",
                "correction": "c",
                "expectedImprovement": "i",
                "explanation": "x",
                "timestamp": "2020-01-01T00:00:00Z",
            },
        },
    )
    assert response.status_code == 400


def test_copilot_without_key():
    response = client.post("/api/copilot", json={"message": "hello", "objects": []})
    assert response.status_code in {502, 503}


def test_sqlite_persistence(tmp_path, monkeypatch):
    from app import config

    db_file = tmp_path / "test_simuforge.db"
    monkeypatch.setattr(config, "DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    payload = {"id": "sql-p1", "name": "SQLite Test", "versions": [], "simulationHistory": []}
    put = client.put("/api/projects/sql-p1", json=payload)
    assert put.status_code == 200
    listed = client.get("/api/projects")
    assert listed.status_code == 200
    assert any(item["id"] == "sql-p1" for item in listed.json())
    deleted = client.delete("/api/projects/sql-p1")
    assert deleted.json()["deleted"] is True


def test_robotic_arm_joint_sweep_simulation():
    assert PHYSICS_AVAILABLE
    arm = {
        "id": "arm-1",
        "name": "3-DOF Arm",
        "kind": "robotic-arm",
        "visible": True,
        "locked": False,
        "transform": {"position": [0, 0.5, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]},
        "dimensions": {"width": 120, "height": 200, "depth": 120, "radius": 60},
        "massKg": 2.5,
        "friction": 0.7,
        "roboticArm": {
            "jointAngles": [0, 20, -15],
            "linkLengths": [120, 100, 90],
        },
    }
    response = client.post(
        "/api/simulations",
        json={
            "objects": [arm],
            "environment": {"gravity": [0, -9.81, 0], "hasGroundPlane": True, "obstacles": []},
            "kind": "joint-sweep",
            "durationS": 1.0,
        },
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert len(data["frames"]) > 5
    first_angles = data["frames"][0]["bodies"][0]["jointAngles"]
    assert first_angles is not None and len(first_angles) == 3


def test_apply_fix_approved_workflow():
    assert PHYSICS_AVAILABLE
    obj_a = _box(1.0)
    obj_b = {**_box(1.0), "id": "box-2", "name": "Box 2", "transform": {"position": [0.05, 1.0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}}
    response = client.post(
        "/api/analysis/apply-fix",
        json={
            "objects": [obj_a, obj_b],
            "environment": {"gravity": [0, -9.81, 0], "hasGroundPlane": True, "obstacles": []},
            "approved": True,
            "kind": "collision-check",
            "duration_s": 1.0,
            "finding": {
                "id": "fix-1",
                "type": "object-collision",
                "severity": "high",
                "objectIds": ["drop-box", "box-2"],
                "title": "Overlap",
                "problem": "Bodies overlap",
                "evidence": "contact",
                "rootCause": "too close",
                "correction": "separate",
                "expectedImprovement": "no contact",
                "explanation": "overlap",
                "timestamp": "2026-01-01T00:00:00Z",
                "proposedPatch": {"action": "separate", "objectId": "box-2", "delta": [3.0, 0.0, 0.0]},
            },
        },
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["comparison"]["beforeContacts"] >= 0
    assert len(data["patchedObjects"]) == 2
    assert data["patchedObjects"][1]["transform"]["position"][0] > 3.0


def test_pdf_report_generation():
    response = client.post(
        "/api/reports/pdf",
        json={
            "project": {
                "id": "p-pdf",
                "name": "PDF Prototype",
                "description": "Engineering test",
                "category": "Robotics",
                "status": "simulated",
                "versions": [],
                "simulationHistory": [],
            },
            "issues": [],
            "comparison": {"beforeContacts": 2, "afterContacts": 0, "verified": True},
        },
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")


def test_vehicle_simulation():
    assert PHYSICS_AVAILABLE
    rover = {
        "id": "rover-1",
        "name": "4-Wheel Rover",
        "kind": "vehicle",
        "visible": True,
        "locked": False,
        "transform": {"position": [-2.0, 0.9, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]},
        "dimensions": {"width": 320, "height": 110, "depth": 200, "radius": 45},
        "massKg": 4.0,
        "friction": 0.9,
    }
    response = client.post(
        "/api/simulations",
        json={
            "objects": [rover],
            "environment": {"gravity": [0, -9.81, 0], "hasGroundPlane": True, "groundFriction": 0.9, "obstacles": []},
            "kind": "trajectory",
            "durationS": 1.2,
        },
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["bodyMetrics"][0]["displacementM"] > 0.05


def test_inclined_plane_simulation():
    assert PHYSICS_AVAILABLE
    slider = _box(2.4)
    slider["transform"]["position"] = [-3.0, 2.4, 0]
    slider["transform"]["rotation"] = [0, 0, -20]
    response = client.post(
        "/api/simulations",
        json={
            "objects": [slider],
            "environment": {
                "gravity": [0, -9.81, 0],
                "hasGroundPlane": True,
                "obstacles": [
                    {
                        "id": "ramp-1",
                        "name": "Ramp",
                        "shape": "ramp",
                        "position": [0, 0.12, 0],
                        "rotation": [0, 0, -20],
                        "size": [1.4, 0.08, 0.6],
                        "friction": 0.25,
                    }
                ],
            },
            "kind": "gravity-drop",
            "durationS": 1.0,
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["frames"]


def test_invalid_project_id_rejected():
    res = client.put("/api/projects/..bad..id", json={"id": "..bad..id", "name": "Bad"})
    assert res.status_code == 400


def test_auth_register_login_and_scoped_projects(tmp_path, monkeypatch):
    from app import config

    db_file = tmp_path / "auth_test.db"
    monkeypatch.setattr(config, "DATABASE_URL", f"sqlite:///{db_file.as_posix()}")

    reg = client.post(
        "/api/auth/register",
        json={"email": "eng@simuforge.dev", "password": "secret123", "name": "Ada", "accountType": "professional"},
    )
    assert reg.status_code == 200, reg.text
    token = reg.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Duplicate email rejected
    dup = client.post(
        "/api/auth/register",
        json={"email": "eng@simuforge.dev", "password": "secret123", "name": "Ada", "accountType": "personal"},
    )
    assert dup.status_code == 409

    # Create user-scoped project
    p = client.put("/api/projects/user-proj-1", json={"id": "user-proj-1", "name": "User Arm"}, headers=headers)
    assert p.status_code == 200

    # Logout & login again -> project still persists
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401

    login = client.post("/api/auth/login", json={"email": "eng@simuforge.dev", "password": "secret123"})
    assert login.status_code == 200
    token2 = login.json()["token"]
    listed = client.get("/api/projects", headers={"Authorization": f"Bearer {token2}"})
    assert any(item["id"] == "user-proj-1" for item in listed.json())


def test_guest_ai_generation_limit_enforced(tmp_path, monkeypatch):
    from app import config, main

    db_file = tmp_path / "guest_test.db"
    monkeypatch.setattr(config, "DATABASE_URL", f"sqlite:///{db_file.as_posix()}")

    async def fake_interpret(prompt: str, category: str):
        return {"modelType": "Mobile Robot", "material": "Aluminium", "length": 300, "width": 180, "height": 120}

    monkeypatch.setattr(main, "interpret_prototype", fake_interpret)

    guest = client.post("/api/auth/guest")
    assert guest.status_code == 200
    headers = {"Authorization": f"Bearer {guest.json()['token']}"}

    r1 = client.post("/api/copilot/prototype", json={"prompt": "rover 1", "category": "Robotics"}, headers=headers)
    assert r1.status_code == 200
    assert r1.json()["guestAiRemaining"] == 1

    r2 = client.post("/api/copilot/prototype", json={"prompt": "rover 2", "category": "Robotics"}, headers=headers)
    assert r2.status_code == 200
    assert r2.json()["guestAiRemaining"] == 0

    r3 = client.post("/api/copilot/prototype", json={"prompt": "rover 3", "category": "Robotics"}, headers=headers)
    assert r3.status_code == 403
    assert "Guest limit reached" in r3.json()["detail"]


def test_scene_parity_and_new_scenarios():
    assert PHYSICS_AVAILABLE
    objects = [
        {**_box(1.5), "id": "cube-1", "name": "Cube", "kind": "box"},
        {**_box(1.2), "id": "gear-1", "name": "Gear", "kind": "gear", "transform": {"position": [2.0, 1.2, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}},
        {**_box(1.2), "id": "beam-1", "name": "Beam", "kind": "beam", "transform": {"position": [-2.0, 1.2, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}},
        {
            "id": "arm-p",
            "name": "Arm",
            "kind": "robotic-arm",
            "visible": True,
            "locked": True,
            "transform": {"position": [0, 0, 2.5], "rotation": [0, 0, 0], "scale": [1, 1, 1]},
            "dimensions": {"width": 120, "height": 200, "depth": 120, "radius": 60},
            "roboticArm": {"jointAngles": [0, 20, -15], "linkLengths": [100, 100, 90]},
        },
    ]
    res = client.post(
        "/api/simulations",
        json={
            "objects": objects,
            "environment": {"gravity": [0, -9.81, 0], "hasGroundPlane": True, "obstacles": []},
            "kind": "conveyor",
            "durationS": 0.6,
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    frame_ids = {b["id"] for b in data["frames"][0]["bodies"]}
    assert frame_ids == {"cube-1", "gear-1", "beam-1", "arm-p"}
    assert "stabilityScore" in data

    # Rolling sphere test
    sphere_res = client.post(
        "/api/simulations",
        json={
            "objects": [{**_box(0.6), "id": "ball-1", "name": "Ball", "kind": "sphere"}],
            "environment": {"gravity": [0, -9.81, 0], "hasGroundPlane": True, "obstacles": []},
            "kind": "rolling",
            "durationS": 0.8,
        },
    )
    assert sphere_res.status_code == 200
    assert sphere_res.json()["bodyMetrics"][0]["displacementM"] > 0.1
