from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field, field_validator


BodyKind = Literal[
    "box",
    "cylinder",
    "sphere",
    "cone",
    "torus",
    "capsule",
    "plane",
    "beam",
    "shaft",
    "gear",
    "robotic-arm",
    "vehicle",
]


class Vec3Model(BaseModel):
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0


class RoboticArmSimSpec(BaseModel):
    joint_angles_deg: list[float] = Field(default_factory=list)
    target_angles_deg: list[float] | None = None
    link_lengths_m: list[float] = Field(default_factory=list)
    link_masses_kg: list[float] = Field(default_factory=list)
    kp: float = Field(default=60.0, ge=0.0, le=1000.0)


class SimBodyInput(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    kind: BodyKind
    is_static: bool = False
    mass_kg: float = Field(default=1.0, ge=0.0, le=100000.0)
    friction: float = Field(default=0.6, ge=0.0, le=5.0)
    restitution: float = Field(default=0.2, ge=0.0, le=1.0)
    position_m: tuple[float, float, float] = (0.0, 0.5, 0.0)
    rotation_deg: tuple[float, float, float] = (0.0, 0.0, 0.0)
    # Half-extents or primary bounding dimensions in meters (full width/height/depth)
    size_m: tuple[float, float, float] = (0.12, 0.12, 0.12)
    radius_m: float = Field(default=0.06, gt=0.0, le=50.0)
    initial_velocity_mps: tuple[float, float, float] = (0.0, 0.0, 0.0)
    conveyor_speed_mps: float = Field(default=0.0, ge=-20.0, le=20.0)
    sensor_range_m: float = Field(default=2.0, ge=0.1, le=25.0)
    robotic_arm: RoboticArmSimSpec | None = None

    @field_validator("size_m")
    @classmethod
    def validate_size(cls, v: tuple[float, float, float]) -> tuple[float, float, float]:
        if any(dim <= 0.0 or dim > 100.0 for dim in v):
            raise ValueError("All size_m dimensions must be > 0 and <= 100 meters.")
        return v


class EnvironmentObstacleInput(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    shape: Literal["box", "cylinder", "sphere", "ramp", "wall", "platform"] = "box"
    position_m: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotation_deg: tuple[float, float, float] = (0.0, 0.0, 0.0)
    size_m: tuple[float, float, float] = (0.5, 0.1, 0.5)
    friction: float = Field(default=0.7, ge=0.0, le=5.0)


class EnvironmentConfigInput(BaseModel):
    preset_id: str = "gravity-drop"
    gravity: tuple[float, float, float] = (0.0, -9.81, 0.0)
    has_ground_plane: bool = True
    ground_y_m: float = Field(default=0.0, ge=-50.0, le=50.0)
    ground_friction: float = Field(default=0.75, ge=0.0, le=5.0)
    bounds_half_extent_m: float = Field(default=5.0, ge=0.5, le=100.0)
    obstacles: list[EnvironmentObstacleInput] = Field(default_factory=list)


class SimulationRunRequest(BaseModel):
    project_name: str = Field(default="SimuForge Prototype", max_length=160)
    test_name: str = Field(default="gravity-drop", max_length=160)
    kind: str | None = None
    duration_s: float = Field(default=3.0, gt=0.05, le=30.0)
    time_step_s: float = Field(default=0.004, ge=0.0005, le=0.05)
    sample_fps: int = Field(default=30, ge=5, le=120)
    bodies: list[SimBodyInput] = Field(min_length=1, max_length=64)
    environment: EnvironmentConfigInput = Field(default_factory=EnvironmentConfigInput)

    @field_validator("bodies")
    @classmethod
    def check_has_simulated_body(cls, v: list[SimBodyInput]) -> list[SimBodyInput]:
        if len(v) == 0:
            raise ValueError("At least one body is required for simulation.")
        return v


class BodyFrameState(BaseModel):
    id: str
    position_m: tuple[float, float, float]
    rotation_deg: tuple[float, float, float]
    linear_velocity_mps: tuple[float, float, float]
    speed_mps: float
    acceleration_mps2: tuple[float, float, float]
    joint_angles_deg: list[float] | None = None
    sensor_distance_m: float | None = None


class CollisionEventRecord(BaseModel):
    time_s: float
    body_a: str
    body_b: str
    contact_point_m: tuple[float, float, float]
    penetration_m: float
    normal_force_n: float


class SimulationFrame(BaseModel):
    time_s: float
    bodies: list[BodyFrameState]
    active_contacts: int


class BodySummaryMetrics(BaseModel):
    id: str
    name: str
    is_static: bool
    initial_position_m: tuple[float, float, float]
    final_position_m: tuple[float, float, float]
    min_y_m: float
    max_speed_mps: float
    displacement_m: float
    collision_count: int
    settled: bool


class SimulationRunResult(BaseModel):
    simulation_id: str
    engine: str
    engine_version: str
    status: Literal["completed", "failed"]
    project_name: str
    test_name: str
    created_at_iso: str
    duration_s: float
    time_step_s: float
    total_steps: int
    sample_fps: int
    frames: list[SimulationFrame]
    collisions: list[CollisionEventRecord]
    body_summaries: list[BodySummaryMetrics]
    warnings: list[str]
    stability_status: Literal["stable", "unstable", "collision-detected"]
    stability_score: float = 100.0
    notes: list[str]
