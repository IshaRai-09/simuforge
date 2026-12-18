from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


IssueSeverity = Literal["critical", "high", "medium", "low", "info"]
IssueType = Literal[
    "object-collision",
    "obstacle-collision",
    "ground-intersection",
    "invalid-placement",
    "joint-limit",
    "unreachable-target",
    "excessive-movement",
    "stability",
    "robotics-config",
    "failed-test",
]


class AnalysisFinding(BaseModel):
    id: str
    type: IssueType
    severity: IssueSeverity
    objectIds: list[str] = Field(default_factory=list)
    title: str
    problem: str
    evidence: str
    rootCause: str
    correction: str
    expectedImprovement: str
    explanation: str
    timestamp: str
    proposedPatch: dict[str, Any] | None = None
    verified: bool | None = None


class AnalysisRequest(BaseModel):
    objects: list[dict[str, Any]] = Field(default_factory=list)
    environment: dict[str, Any] = Field(default_factory=dict)
    simulation: dict[str, Any] | None = None
    target: list[float] | None = None


class ApplyFixRequest(BaseModel):
    objects: list[dict[str, Any]]
    environment: dict[str, Any] = Field(default_factory=dict)
    finding: AnalysisFinding
    kind: str = "gravity-drop"
    duration_s: float = 3.0
    project_name: str = "SimuForge Prototype"
    approved: bool = False


class ApplyFixResponse(BaseModel):
    checkpointNote: str
    patchedObjects: list[dict[str, Any]]
    before: dict[str, Any]
    after: dict[str, Any] | None = None
    comparison: dict[str, Any]
    verified: bool
    remainingIssues: list[AnalysisFinding] = Field(default_factory=list)
    message: str
