import { useState } from 'react'
import type { Project, DesignVersion } from '../types/project'
import type { AnalysisIssue, ApplyFixComparison } from '../types/analysis'
import {
  exportMarkdownReport,
  exportMetricsCsv,
  exportProjectJson,
  exportSceneJson,
  exportSceneMesh,
} from '../services/export'
import { downloadReportPdf } from '../services/api'

function downloadText(filename: string, text: string, type = 'text/plain') {
  const blob = new Blob([text], { type })
  downloadBlob(filename, blob)
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export default function ReportLab({
  project,
  issues,
  comparison,
  onBack,
  onRestoreVersion,
}: {
  project: Project
  issues: AnalysisIssue[]
  comparison?: ApplyFixComparison | null
  onBack: () => void
  onRestoreVersion: (version: DesignVersion) => void
}) {
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)

  const latest = project.simulationHistory.at(-1)
  const previous = project.simulationHistory.length >= 2 ? project.simulationHistory.at(-2) : undefined
  const scene = project.workspaceEdits?.scene?.objects ?? []
  const series = latest?.series ?? []
  const maxSeries = Math.max(0.001, ...series.map((s) => s.maxSpeedMps))

  async function handlePdfDownload() {
    setPdfBusy(true)
    setPdfError(null)
    try {
      const blob = await downloadReportPdf(project, issues, comparison ?? null)
      downloadBlob(`${project.name.replace(/[^a-z0-9]+/gi, '-')}-report.pdf`, blob)
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'PDF generation failed.')
    } finally {
      setPdfBusy(false)
    }
  }

  function buildGuide() {
    const guide = `# ${project.name} — Physical Build & Test Guide\n\n## Prototype summary\n- Category: ${project.category}\n- Model: ${project.configuration?.modelType ?? 'Not configured'}\n- Material selection: ${project.configuration?.material ?? 'Not specified'}\n- Dimensions (mm): ${project.configuration?.length ?? '-'} × ${project.configuration?.width ?? '-'} × ${project.configuration?.height ?? '-'}\n\n## Parts / BOM starter\n${scene.map((o, i) => `${i + 1}. ${o.name} (${o.kind}) — material ${o.material}; confirm dimensions and fasteners in CAD before fabrication.`).join('\n') || '- Create/save model objects in the workspace first.'}\n\n## Build procedure\n1. Review the saved model and verify every dimension against a physical design drawing.\n2. Select materials and fabrication processes appropriate to the loads and use case.\n3. Fabricate or purchase each component; deburr and inspect parts.\n4. Assemble using appropriate fasteners and verify clearances by hand before energizing.\n5. Check wiring, power limits, emergency stop and guarding for any powered system.\n6. Test at low speed / low energy in a clear controlled area.\n7. Record measurements and compare them with simulation predictions.\n\n## Current simulation status\n${latest ? `Last test: ${latest.kind}; engine=${latest.engine}; passed=${latest.passed}; contact count=${latest.collisionCount}.` : 'No simulation recorded.'}\n\n## Safety and validation\nThis generated guide is a planning aid only. It is not a certified drawing, safety assessment, manufacturing instruction, or evidence of hardware validation. Use qualified engineering review before construction or operation.\n`
    downloadText(`${project.name.replace(/[^a-z0-9]+/gi, '-')}-build-guide.md`, guide, 'text/markdown')
  }

  function downloadSource() {
    const model = (project.configuration?.modelType ?? 'Prototype').toLowerCase()
    let code: string
    if (model.includes('mobile') || model.includes('obstacle')) {
      code = `// SimuForge generated starter — NOT hardware tested\nconst int TRIG_PIN = 8;\nconst int ECHO_PIN = 9;\nconst int LEFT_PWM = 5;\nconst int RIGHT_PWM = 6;\nvoid setup(){ pinMode(TRIG_PIN,OUTPUT); pinMode(ECHO_PIN,INPUT); Serial.begin(9600); }\nvoid loop(){ delay(40); }\n`
    } else if (model.includes('arm') || model.includes('gripper')) {
      code = `// SimuForge generated robotic-arm servo starter — NOT hardware tested\n#include <Servo.h>\nServo joints[3];\nconst int servoPins[3]={3,5,6};\nvoid setup(){for(int i=0;i<3;i++){joints[i].attach(servoPins[i]);joints[i].write(90);}}\nvoid loop(){ delay(500); }\n`
    } else {
      code = `// SimuForge source-code starter for ${project.configuration?.modelType ?? 'prototype'}\nvoid setup(){ Serial.begin(9600); }\nvoid loop(){ delay(100); }\n`
    }
    downloadText(`${project.name.replace(/[^a-z0-9]+/gi, '-')}-starter.ino`, code)
  }

  return (
    <main className="sf-page">
      <header className="sf-top">
        <button className="sf-ghost" onClick={onBack}>
          ← Workspace
        </button>
        <span>Engineering Reports &amp; Export</span>
        <button
          className="sf-primary"
          disabled={pdfBusy}
          onClick={() => void handlePdfDownload()}
        >
          {pdfBusy ? 'Generating PDF…' : '⬇ Download PDF Report'}
        </button>
      </header>
      <section className="sf-card">
        <p className="sf-eyebrow">ENGINEERING DOCUMENTATION</p>
        <h1>Prototype report</h1>
        <p className="sf-muted">
          Export PDF engineering reports, simulation metrics, before/after comparisons, 3D meshes, and project snapshots.
        </p>

        {pdfError && (
          <p className="sf-note" role="alert">
            {pdfError}
          </p>
        )}

        <div className="sf-export-grid">
          <button onClick={() => void handlePdfDownload()}>
            <b>PDF Engineering Report</b>
            <span>Formatted ReportLab PDF with metrics, collisions &amp; findings</span>
          </button>
          <button onClick={() => exportProjectJson(project)}>
            <b>Project JSON</b>
            <span>Project metadata, saved configuration, history</span>
          </button>
          <button onClick={() => exportSceneJson(scene, project.environment!)}>
            <b>Scene JSON</b>
            <span>3D object transforms and environment</span>
          </button>
          <button onClick={() => exportMarkdownReport(project, issues)}>
            <b>Markdown report</b>
            <span>Summary, test results, findings and caveats</span>
          </button>
          <button onClick={() => exportMetricsCsv(project)}>
            <b>Metrics CSV</b>
            <span>Simulation metrics in spreadsheet format</span>
          </button>
          <button onClick={buildGuide}>
            <b>Physical build guide</b>
            <span>Draft BOM and cautious assembly/testing outline</span>
          </button>
          <button onClick={downloadSource}>
            <b>Firmware starter</b>
            <span>Editable Arduino sketch template; not hardware tested</span>
          </button>
          <button onClick={() => void exportSceneMesh(scene, 'stl')}>
            <b>Export STL</b>
            <span>Mesh approximation for inspection and printing workflow</span>
          </button>
          <button onClick={() => void exportSceneMesh(scene, 'obj')}>
            <b>Export OBJ</b>
            <span>Approximate mesh export</span>
          </button>
          <button onClick={() => void exportSceneMesh(scene, 'gltf')}>
            <b>Export GLB</b>
            <span>3D scene mesh export</span>
          </button>
        </div>

        <div className="sf-report-preview">
          <h2>{project.name}</h2>
          <p>{project.description || 'No project description.'}</p>
          <div className="sf-result-grid">
            <div>
              <b>{scene.length}</b>
              <span>Scene objects</span>
            </div>
            <div>
              <b>{project.versions.length}</b>
              <span>Versions</span>
            </div>
            <div>
              <b>{project.simulationHistory.length}</b>
              <span>Simulation runs</span>
            </div>
            <div>
              <b>{issues.length}</b>
              <span>Current findings</span>
            </div>
          </div>

          <h3>Simulation status &amp; performance</h3>
          {latest ? (
            <>
              <p>
                {latest.kind} — {latest.passed ? 'Stable / Passed' : 'Findings recorded'} ·{' '}
                {latest.collisionCount} contacts · stability: {latest.stabilityStatus} · engine:{' '}
                {latest.engine}
              </p>
              {series.length > 1 && (
                <svg className="sf-sparkline" viewBox="0 0 320 64" role="img" aria-label="Peak speed over time">
                  <polyline
                    fill="none"
                    stroke="#60a5fa"
                    strokeWidth="2"
                    points={series
                      .map((sample, i) => `${(i / (series.length - 1)) * 320},${64 - (sample.maxSpeedMps / maxSeries) * 56}`)
                      .join(' ')}
                  />
                </svg>
              )}
              {latest.bodyMetrics.length > 0 && (
                <div className="sf-table-wrap">
                  <table className="sf-table">
                    <thead>
                      <tr>
                        <th>Object</th>
                        <th>Displacement (m)</th>
                        <th>Peak speed (m/s)</th>
                        <th>Min Y (m)</th>
                        <th>Contacts</th>
                        <th>Settled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {latest.bodyMetrics.map((b) => (
                        <tr key={b.id}>
                          <td>{b.name}</td>
                          <td>{b.displacementM.toFixed(4)}</td>
                          <td>{b.maxSpeedMps.toFixed(4)}</td>
                          <td>{b.minYM.toFixed(4)}</td>
                          <td>{b.collisionCount}</td>
                          <td>{b.settled ? 'Yes' : 'No'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p>Simulation has not been run yet.</p>
          )}

          {(comparison || (previous && latest)) && (
            <>
              <h3>Before / After Comparison</h3>
              {comparison ? (
                <div className="sf-result-grid">
                  <div>
                    <b>
                      {comparison.beforeContacts} → {comparison.afterContacts}
                    </b>
                    <span>Non-ground contacts</span>
                  </div>
                  <div>
                    <b>
                      {comparison.beforeDisplacementM.toFixed(3)} → {comparison.afterDisplacementM.toFixed(3)} m
                    </b>
                    <span>Total displacement</span>
                  </div>
                  <div>
                    <b>
                      {comparison.beforeStability} → {comparison.afterStability}
                    </b>
                    <span>Stability</span>
                  </div>
                  <div>
                    <b>{comparison.verified ? 'Verified' : 'Unverified'}</b>
                    <span>Fix verification</span>
                  </div>
                </div>
              ) : (
                previous &&
                latest && (
                  <div className="sf-result-grid">
                    <div>
                      <b>
                        {previous.collisionCount} → {latest.collisionCount}
                      </b>
                      <span>Contacts (prev → latest)</span>
                    </div>
                    <div>
                      <b>
                        {previous.stabilityStatus} → {latest.stabilityStatus}
                      </b>
                      <span>Stability (prev → latest)</span>
                    </div>
                  </div>
                )
              )}
            </>
          )}

          <h3>Analysis findings</h3>
          {issues.length ? (
            issues.map((i) => (
              <p key={i.id}>
                <b>
                  {i.severity.toUpperCase()} — {i.title}
                </b>
                <br />
                {i.problem ?? i.explanation}
              </p>
            ))
          ) : (
            <p>Current analysis shows no findings, or has not been run.</p>
          )}

          <h3>Design iteration history ({project.versions.length})</h3>
          {project.versions.length === 0 ? (
            <p>No saved checkpoints yet. Save the workspace or run a test to create a version.</p>
          ) : (
            <div className="sf-version-list">
              {[...project.versions].reverse().map((version) => (
                <article className="sf-version" key={version.id}>
                  <div>
                    <b>{version.label}</b>
                    <small>{new Date(version.createdAt).toLocaleString()}</small>
                    <p>{version.notes}</p>
                    <span>
                      {version.workspaceEdits.scene?.objects.length ?? 0} objects · {version.issues.length}{' '}
                      findings · {version.simulation?.kind ?? 'design checkpoint'}
                    </span>
                  </div>
                  <button className="sf-ghost" onClick={() => onRestoreVersion(version)}>
                    Restore this version
                  </button>
                </article>
              ))}
            </div>
          )}

          <div className="sf-note">
            Reports document software rigid-body simulation and geometric analysis only. They are not hardware validation, FEA, or certification.
          </div>
        </div>
      </section>
    </main>
  )
}
