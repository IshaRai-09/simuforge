import { useEffect, useMemo, useState } from 'react'
import type { EnvironmentConfig } from '../types/environment'
import type { SceneObject } from '../types/workspace'
import type { SimulationKind, SimulationResultSummary } from '../types/simulation'
import { runRemoteSimulation } from '../services/api'
import { analyzeScene } from '../services/analysis'
import SimulationPlayback3D from '../SimulationPlayback3D'
import '../SimulationPlayback.css'

type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'completed'

export default function SimulationLab({ objects, environment, onRun, latest, onBack, projectName }: {
  objects: SceneObject[]
  environment: EnvironmentConfig
  onRun: (result: SimulationResultSummary) => void
  latest?: SimulationResultSummary
  onBack: () => void
  projectName?: string
}) {
  const [kind, setKind] = useState<SimulationKind>('gravity-drop')
  const [duration, setDuration] = useState(3)
  const [speed, setSpeed] = useState(1)
  const [result, setResult] = useState<SimulationResultSummary | undefined>(latest)
  const [frameIndex, setFrameIndex] = useState(0)
  const [status, setStatus] = useState<PlaybackStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [diagnosisOpen, setDiagnosisOpen] = useState(true)

  const frames = result?.frames ?? []
  const currentFrame = frames[frameIndex]
  const issues = useMemo(
    () => analyzeScene(objects, environment).filter((issue) => issue.severity !== 'info'),
    [objects, environment],
  )

  useEffect(() => {
    if (status !== 'playing' || !frames.length) return
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev >= frames.length - 1) {
          setStatus('completed')
          return prev
        }
        return prev + 1
      })
    }, Math.max(16, 1000 / ((result?.sampleFps ?? 30) * speed)))
    return () => window.clearInterval(timer)
  }, [status, frames.length, speed, result?.sampleFps])

  async function run() {
    setBusy(true)
    setError(null)
    try {
      const simulation = await runRemoteSimulation({
        objects,
        environment,
        kind,
        durationS: Math.max(0.5, Math.min(20, duration)),
        projectName,
      })
      setResult(simulation)
      setFrameIndex(0)
      setStatus('paused')
      onRun(simulation)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed')
    } finally {
      setBusy(false)
    }
  }

  const series = result?.series ?? []
  const maxSeries = Math.max(0.001, ...series.map((s) => s.maxSpeedMps))

  return (
    <main className="sf-page sf-sim-upgrade">
      <header className="sf-top">
        <button className="sf-ghost" onClick={onBack}>← Workspace</button>
        <span>Simulation Lab</span>
        <span className="sf-status">{result?.engine ?? 'PHYSICS ENGINE'}</span>
      </header>
      <section className="sf-card">
        <p className="sf-eyebrow">VIRTUAL TEST</p>
        <h1>Simulation &amp; Playback</h1>
        <p className="sf-muted">
          Runs are executed on the backend rigid-body physics engine. Playback shows recorded physics states, not fabricated motion.
        </p>
        <div className="sf-form-grid">
          <label>Test type
            <select value={kind} onChange={(e) => setKind(e.target.value as SimulationKind)}>
              <option value="gravity-drop">Gravity / stability</option>
              <option value="collision-check">Collision check</option>
              <option value="rolling">Rolling object</option>
              <option value="joint-sweep">Robotic arm joint actuation</option>
              <option value="vehicle-navigation">Wheeled robot navigation</option>
              <option value="obstacle-avoidance">Obstacle avoidance (raycast)</option>
              <option value="conveyor">Conveyor belt transport</option>
              <option value="trajectory">Trajectory</option>
            </select>
          </label>
          <label>Duration (seconds)
            <input type="number" min={0.5} max={20} step={0.5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
          </label>
          <div className="sf-full sf-sim-summary">
            <div><strong>{objects.filter((o) => o.visible).length}</strong><span>Visible objects</span></div>
            <div><strong>{environment.obstacles.length}</strong><span>Environment obstacles</span></div>
            <div><strong>{environment.gravity[1].toFixed(1)}</strong><span>Gravity Y m/s²</span></div>
          </div>
        </div>
        <button className="sf-primary sf-run" disabled={!objects.length || busy} onClick={() => void run()}>
          {busy ? 'Running physics simulation…' : '▶ Run & record simulation'}
        </button>
        {error && <p className="sf-note" role="alert">{error}</p>}

        {currentFrame && (
          <div className="sf-playback-section">
            <SimulationPlayback3D
              objects={objects}
              environment={environment}
              frame={currentFrame}
              frames={frames}
              frameIndex={frameIndex}
              contacts={result?.collisions ?? []}
              engineLabel={result?.engine ?? 'Physics'}
            />
            <div className="sf-playback-controls">
              <button onClick={() => { setFrameIndex(0); setStatus('paused') }}>⏮ Reset</button>
              <button onClick={() => { setFrameIndex((i) => Math.max(0, i - 1)); setStatus('paused') }} title="Previous frame">◀</button>
              <button onClick={() => setStatus(status === 'playing' ? 'paused' : 'playing')}>
                {status === 'playing' ? '⏸ Pause' : '▶ Play'}
              </button>
              <button onClick={() => { setFrameIndex((i) => Math.min(frames.length - 1, i + 1)); setStatus('paused') }} title="Next frame">▶|</button>
              <button onClick={() => { setStatus('idle'); setFrameIndex(0) }}>⏹ Stop</button>
              <button onClick={() => { setFrameIndex(frames.length - 1); setStatus('completed') }}>⏭ End</button>
              <label>Speed
                <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                  <option value={0.25}>0.25×</option>
                  <option value={0.5}>0.5×</option>
                  <option value={1}>1×</option>
                  <option value={2}>2×</option>
                  <option value={4}>4×</option>
                </select>
              </label>
              <span>{currentFrame.time.toFixed(2)} / {result?.durationS.toFixed(2)} s · Frame {frameIndex + 1}/{frames.length}</span>
            </div>
            <input
              className="sf-timeline-slider"
              type="range"
              min={0}
              max={Math.max(0, frames.length - 1)}
              value={frameIndex}
              onChange={(e) => { setFrameIndex(Number(e.target.value)); setStatus('paused') }}
            />
            {series.length > 1 && (
              <svg className="sf-sparkline" viewBox="0 0 320 64" role="img" aria-label="Peak speed over time">
                <polyline
                  fill="none"
                  stroke="#60a5fa"
                  strokeWidth="2"
                  points={series.map((sample, i) => `${(i / (series.length - 1)) * 320},${64 - (sample.maxSpeedMps / maxSeries) * 56}`).join(' ')}
                />
              </svg>
            )}
          </div>
        )}

        {result && (
          <div className="sf-results">
            <div className={`sf-result-banner ${result.passed ? 'pass' : 'fail'}`}>
              <div>
                <h2>{result.passed ? 'No dynamic failure detected' : 'Potential issues detected'}</h2>
                <p>{result.stabilityStatus.replaceAll('-', ' ')} · Score {result.stabilityScore ?? 100}/100 · {result.engine}</p>
              </div>
              <strong>{result.collisionCount} contacts</strong>
            </div>
            {!result.passed && <div className="sf-fail-flag">Failure indicator: review contacts, residual motion, and the analysis lab before applying a fix.</div>}
            <div className="sf-result-grid">
              <div><b>{result.durationS.toFixed(1)} s</b><span>Duration</span></div>
              <div><b>{result.bodyMetrics.length}</b><span>Tracked bodies</span></div>
              <div><b>{result.bodyMetrics.reduce((m, b) => Math.max(m, b.maxSpeedMps), 0).toFixed(3)}</b><span>Peak speed (m/s)</span></div>
              <div><b>{result.issueCount}</b><span>Non-ground contacts</span></div>
            </div>
            {result.bodyMetrics.length > 0 && (
              <div className="sf-table-wrap">
                <table className="sf-table">
                  <thead>
                    <tr><th>Object</th><th>Displacement (m)</th><th>Peak speed (m/s)</th><th>Min Y (m)</th><th>Settled</th></tr>
                  </thead>
                  <tbody>
                    {result.bodyMetrics.map((b) => (
                      <tr key={b.id}>
                        <td>{b.name}</td>
                        <td>{b.displacementM.toFixed(4)}</td>
                        <td>{b.maxSpeedMps.toFixed(4)}</td>
                        <td>{b.minYM.toFixed(4)}</td>
                        <td>{b.settled ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="sf-diagnostics">
          <button className="sf-diagnostics-toggle" onClick={() => setDiagnosisOpen((v) => !v)}>
            Static geometry diagnostics {issues.length ? `(${issues.length})` : '(clear)'} {diagnosisOpen ? '▾' : '▸'}
          </button>
          {diagnosisOpen && (
            <div>
              {issues.length ? issues.map((issue) => (
                <article className="sf-diagnostic-item" key={issue.id}>
                  <strong>{issue.severity.toUpperCase()} · {issue.title}</strong>
                  <p>{issue.explanation}</p>
                  <div><b>Suggested correction:</b> {issue.correction}</div>
                </article>
              )) : <p className="sf-muted">Static geometry checks found no issues.</p>}
            </div>
          )}
        </div>

        {(result?.logs?.length || result?.collisions?.length) && (
          <section className="sf-event-log">
            <h3>Simulation log</h3>
            {result?.logs?.map((line, i) => <div key={`log-${i}`}><time>log</time><span>{line}</span></div>)}
            {result?.collisions?.slice(0, 40).map((event, i) => (
              <div key={`${event.time}-${i}`}>
                <time>{event.time.toFixed(2)} s</time>
                <span>Contact {event.bodyA} × {event.bodyB} · F={event.normalForceN.toFixed(1)} N</span>
              </div>
            ))}
          </section>
        )}
      </section>
    </main>
  )
}
