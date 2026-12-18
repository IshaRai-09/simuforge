import { useMemo, useState } from 'react'
import type { AnalysisIssue, ApplyFixComparison } from '../types/analysis'
import type { EnvironmentConfig } from '../types/environment'
import type { SimulationKind, SimulationResultSummary } from '../types/simulation'
import type { SceneObject, WorkspaceEdits } from '../types/workspace'
import { analyzeScene } from '../services/analysis'
import {
  applyBatchRemoteFixes,
  applyRemoteFix,
  explainAnalysisWithAI,
  runPhysicsAnalysis,
  saveBaseline,
  type ApplyFixResult,
} from '../services/api'

export default function AnalysisLab({
  objects,
  environment,
  latestSimulation,
  projectName,
  onApply,
  onBack,
}: {
  objects: SceneObject[]
  environment: EnvironmentConfig
  latestSimulation?: SimulationResultSummary
  projectName?: string
  onApply: (
    edits: WorkspaceEdits,
    issues: AnalysisIssue[],
    meta?: {
      simulation?: SimulationResultSummary | null
      comparison?: ApplyFixComparison | null
      note?: string
    },
  ) => void
  onBack: () => void
}) {
  const [simKind, setSimKind] = useState<SimulationKind>(latestSimulation?.kind ?? 'gravity-drop')
  const [durationS, setDurationS] = useState(2.5)
  const [remoteIssues, setRemoteIssues] = useState<AnalysisIssue[] | null>(null)
  const [simResult, setSimResult] = useState<SimulationResultSummary | undefined>(latestSimulation)
  const [busyScan, setBusyScan] = useState(false)
  const [busyFixId, setBusyFixId] = useState<string | null>(null)
  const [pendingApproval, setPendingApproval] = useState<AnalysisIssue | null>(null)
  const [fixResult, setFixResult] = useState<ApplyFixResult | null>(null)
  const [aiExplanation, setAiExplanation] = useState<string | null>(null)
  const [busyAi, setBusyAi] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const issues = useMemo(
    () => remoteIssues ?? analyzeScene(objects, environment),
    [remoteIssues, objects, environment],
  )

  async function runFullPhysicsDiagnosis() {
    if (!objects.length) return
    setBusyScan(true)
    setError(null)
    setFixResult(null)
    try {
      const res = await runPhysicsAnalysis({
        objects,
        environment,
        kind: simKind,
        durationS,
        projectName,
      })
      setSimResult(res.simulation)
      setRemoteIssues(res.findings)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Physics diagnosis failed.')
    } finally {
      setBusyScan(false)
    }
  }

  async function handleExplainWithAI() {
    setBusyAi(true)
    setError(null)
    try {
      const res = await explainAnalysisWithAI({
        findings: issues,
        simulation: simResult ?? null,
        objects,
      })
      setAiExplanation(res.reply)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI explanation unavailable.')
    } finally {
      setBusyAi(false)
    }
  }

  async function executeApprovedFix(issue: AnalysisIssue) {
    setBusyFixId(issue.id)
    setError(null)
    try {
      const res = await applyRemoteFix({
        objects,
        environment,
        finding: issue,
        kind: simKind,
        duration_s: durationS,
        project_name: projectName,
        approved: true,
      })
      setFixResult(res)
      setPendingApproval(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply and verify fix.')
    } finally {
      setBusyFixId(null)
    }
  }

  async function executeBatchFixes() {
    const fixable = issues.filter((i) => i.proposedPatch)
    if (!fixable.length) return
    setBusyFixId('batch')
    setError(null)
    try {
      const res = await applyBatchRemoteFixes({
        objects,
        environment,
        findings: fixable,
        kind: simKind,
        duration_s: durationS,
        project_name: projectName,
        approved: true,
      })
      setFixResult(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch fix failed.')
    } finally {
      setBusyFixId(null)
    }
  }

  async function handleSaveBaseline() {
    try {
      await saveBaseline({
        projectId: projectName || 'simuforge-project',
        category: 'Robotics',
        name: `${projectName || 'Prototype'} Baseline`,
        payload: {
          objectsCount: objects.length,
          passed: simResult?.passed ?? true,
          stabilityScore: simResult?.stabilityScore ?? 100,
          issuesCount: issues.filter((i) => i.severity !== 'info').length,
        },
      })
      setError('Baseline saved to regression library.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save baseline.')
    }
  }

  function commitVerifiedFix() {
    if (!fixResult) return
    const edits: WorkspaceEdits = {
      jointAngles: [],
      linkLengths: [],
      linkMaterials: [],
      scene: {
        objects: fixResult.patchedObjects,
        viewport: { renderMode: 'solid', showGrid: true, showAxes: true, snapToGrid: false },
      },
      environment,
    }
    onApply(edits, fixResult.remainingIssues, {
      simulation: fixResult.after,
      comparison: fixResult.comparison,
      note: fixResult.verified
        ? 'Verified physics fix applied'
        : 'Fix checkpoint applied (verification pending)',
    })
  }

  const actionableIssues = issues.filter((i) => i.severity !== 'info')

  return (
    <main className="sf-page">
      <header className="sf-top">
        <button className="sf-ghost" onClick={onBack}>
          ← Workspace
        </button>
        <span>AI Failure Diagnosis &amp; Fix Verification</span>
        <div className="sf-buttons">
          <button
            className="sf-ghost"
            disabled={busyAi || !issues.length}
            onClick={() => void handleExplainWithAI()}
          >
            {busyAi ? 'Asking AI…' : '✦ Explain with AI'}
          </button>
          <button
            className="sf-primary"
            disabled={busyScan || !objects.length}
            onClick={() => void runFullPhysicsDiagnosis()}
          >
            {busyScan ? 'Running Physics Diagnosis…' : 'Run Physics Diagnosis'}
          </button>
        </div>
      </header>

      <section className="sf-card">
        <p className="sf-eyebrow">ENGINEERING DIAGNOSIS</p>
        <h1>Detect failures, approve fixes, and verify with physics</h1>
        <p className="sf-muted">
          Runs a backend rigid-body physics simulation to detect collisions, instability, excessive movement,
          ground intersection, and robotics joint limits. Fixes are never claimed successful until re-simulated and compared.
        </p>

        <div className="sf-form-grid">
          <label>
            Simulation test type
            <select
              value={simKind}
              onChange={(e) => setSimKind(e.target.value as SimulationKind)}
            >
              <option value="gravity-drop">Gravity / stability</option>
              <option value="collision-check">Collision check</option>
              <option value="joint-sweep">Joint sweep</option>
              <option value="trajectory">Trajectory</option>
            </select>
          </label>
          <label>
            Verification duration (s)
            <input
              type="number"
              min={0.5}
              max={10}
              step={0.5}
              value={durationS}
              onChange={(e) => setDurationS(Number(e.target.value))}
            />
          </label>
        </div>

        {error && (
          <p className="sf-note" role="alert">
            {error}
          </p>
        )}

        {aiExplanation && (
          <div className="sf-issue" style={{ borderColor: '#3886ef' }}>
            <div className="sf-issue-top">
              <span className="sf-severity info">AI COPILOT</span>
              <span>Engineering Explanation</span>
            </div>
            <p style={{ whiteSpace: 'pre-wrap' }}>{aiExplanation}</p>
          </div>
        )}

        {fixResult && (
          <div className="sf-results" style={{ marginBottom: 24 }}>
            <div className={`sf-result-banner ${fixResult.verified ? 'pass' : 'fail'}`}>
              <div>
                <h2>
                  {fixResult.verified
                    ? 'Fix Verified by Physics Rerun'
                    : 'Fix Applied as Checkpoint — Residual Issues Remain'}
                </h2>
                <p>{fixResult.message}</p>
              </div>
              <strong>{fixResult.verified ? 'VERIFIED' : 'UNVERIFIED'}</strong>
            </div>

            <div className="sf-result-grid">
              <div>
                <b>
                  {fixResult.comparison.beforeContacts} → {fixResult.comparison.afterContacts}
                </b>
                <span>Non-ground contacts</span>
              </div>
              <div>
                <b>
                  {fixResult.comparison.beforeDisplacementM.toFixed(3)} →{' '}
                  {fixResult.comparison.afterDisplacementM.toFixed(3)} m
                </b>
                <span>Total displacement</span>
              </div>
              <div>
                <b>
                  {fixResult.comparison.beforeStability} → {fixResult.comparison.afterStability}
                </b>
                <span>Stability status</span>
              </div>
              <div>
                <b>{fixResult.remainingIssues.length}</b>
                <span>Remaining issues</span>
              </div>
            </div>

            <div className="sf-actions">
              <button className="sf-ghost" onClick={() => setFixResult(null)}>
                Discard
              </button>
              <button className="sf-primary" onClick={commitVerifiedFix}>
                Save Checkpoint &amp; Apply to 3D Scene →
              </button>
            </div>
          </div>
        )}

        <div className="sf-analysis-counts">
          <span>
            <b>{issues.length}</b> findings
          </span>
          <span>
            <b>{actionableIssues.filter((i) => i.severity === 'critical' || i.severity === 'high').length}</b>{' '}
            high severity
          </span>
          {issues.some((i) => i.proposedPatch) && (
            <button
              type="button"
              className="sf-primary"
              disabled={busyFixId !== null}
              onClick={() => void executeBatchFixes()}
            >
              {busyFixId === 'batch' ? 'Applying Batch…' : 'Batch Apply All Fixable'}
            </button>
          )}
          <button type="button" className="sf-ghost" onClick={() => void handleSaveBaseline()}>
            Save Regression Baseline
          </button>
          {simResult && (
            <span>
              <b>{simResult.engine}</b> ({simResult.stabilityStatus})
            </span>
          )}
        </div>

        {issues.map((issue) => (
          <article className="sf-issue" key={issue.id}>
            <div className="sf-issue-top">
              <span className={`sf-severity ${issue.severity}`}>{issue.severity}</span>
              <span>{issue.type.replaceAll('-', ' ')}</span>
            </div>
            <h3>{issue.title}</h3>
            <p>
              <strong>Problem:</strong> {issue.problem ?? issue.explanation}
            </p>
            {issue.evidence && (
              <p>
                <strong>Evidence:</strong> <code>{issue.evidence}</code>
              </p>
            )}
            {issue.rootCause && (
              <p>
                <strong>Root cause:</strong> {issue.rootCause}
              </p>
            )}
            <div className="sf-fix">
              <b>Suggested correction</b>
              <p>{issue.correction}</p>
              {issue.expectedImprovement && (
                <p>
                  <strong>Expected outcome:</strong> {issue.expectedImprovement}
                </p>
              )}
              {issue.proposedPatch && (
                <p>
                  <strong>Proposed modification:</strong>{' '}
                  <code>{JSON.stringify(issue.proposedPatch)}</code>
                </p>
              )}
            </div>

            {issue.proposedPatch && (
              pendingApproval?.id === issue.id ? (
                <div className="sf-buttons">
                  <button
                    className="sf-primary"
                    disabled={busyFixId === issue.id}
                    onClick={() => void executeApprovedFix(issue)}
                  >
                    {busyFixId === issue.id
                      ? 'Saving checkpoint & re-simulating…'
                      : 'Approve, Apply Fix & Verify Physics →'}
                  </button>
                  <button
                    className="sf-ghost"
                    disabled={busyFixId === issue.id}
                    onClick={() => setPendingApproval(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  className="sf-ghost"
                  onClick={() => setPendingApproval(issue)}
                >
                  Review &amp; Apply Fix →
                </button>
              )
            )}
          </article>
        ))}

        {issues.length === 0 && (
          <div className="sf-empty">
            No issues found. Click &ldquo;Run Physics Diagnosis&rdquo; to test dynamic rigid-body behavior.
          </div>
        )}
      </section>
    </main>
  )
}
