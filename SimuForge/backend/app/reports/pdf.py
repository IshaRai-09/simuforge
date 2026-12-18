from __future__ import annotations

from io import BytesIO
from typing import Any

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib import colors


def build_project_pdf(project: dict[str, Any], issues: list[dict[str, Any]], comparison: dict[str, Any] | None = None) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, title=f"{project.get('name', 'SimuForge')} report")
    styles = getSampleStyleSheet()
    story = [
        Paragraph("SimuForge Engineering Report", styles["Title"]),
        Paragraph(str(project.get("name", "Untitled")), styles["Heading1"]),
        Paragraph(str(project.get("description") or "No description."), styles["BodyText"]),
        Spacer(1, 12),
        Paragraph(
            f"Category: {project.get('category')} · Status: {project.get('status')} · "
            f"Versions: {len(project.get('versions') or [])}",
            styles["BodyText"],
        ),
    ]
    history = project.get("simulationHistory") or []
    latest = history[-1] if history else None
    if latest:
        story += [
            Paragraph("Latest simulation", styles["Heading2"]),
            Paragraph(
                f"Engine: {latest.get('engine')} · Kind: {latest.get('kind')} · "
                f"Duration: {latest.get('durationS')}s · Stability: {latest.get('stabilityStatus')} · "
                f"Contacts: {latest.get('collisionCount')} · Passed: {latest.get('passed')}",
                styles["BodyText"],
            ),
        ]
        metrics = [["Object", "Displacement m", "Peak speed m/s", "Settled"]]
        for body in latest.get("bodyMetrics") or []:
            metrics.append(
                [
                    str(body.get("name")),
                    str(body.get("displacementM")),
                    str(body.get("maxSpeedMps")),
                    str(body.get("settled")),
                ]
            )
        table = Table(metrics, hAlign="LEFT")
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#94a3b8")),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#f8fafc")),
                ]
            )
        )
        story.append(table)
    story.append(Paragraph("Findings", styles["Heading2"]))
    if not issues:
        story.append(Paragraph("No findings supplied.", styles["BodyText"]))
    for issue in issues:
        story.append(
            Paragraph(
                f"<b>{issue.get('severity', '').upper()} — {issue.get('title')}</b><br/>"
                f"{issue.get('problem') or issue.get('explanation')}<br/>"
                f"Evidence: {issue.get('evidence', 'n/a')}<br/>"
                f"Root cause: {issue.get('rootCause', 'n/a')}<br/>"
                f"Correction: {issue.get('correction')}<br/>"
                f"Expected improvement: {issue.get('expectedImprovement', 'n/a')}",
                styles["BodyText"],
            )
        )
        story.append(Spacer(1, 8))
    if comparison:
        story += [
            Paragraph("Before / after comparison", styles["Heading2"]),
            Paragraph(str(comparison), styles["BodyText"]),
        ]
    story.append(
        Paragraph(
            "This report documents software simulation and analysis. It is not hardware validation, FEA, or certification.",
            styles["Italic"],
        )
    )
    doc.build(story)
    return buffer.getvalue()
