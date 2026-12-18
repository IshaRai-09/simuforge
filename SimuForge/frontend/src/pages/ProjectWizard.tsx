import { useState } from 'react'
import type { ProjectCategory } from '../types/project'
import type { PrototypeConfiguration } from './PrototypeConfig'
import { generatePrototypeConfig, refinePrototypeConfig } from '../services/api'

export interface WizardData {
  name: string
  description: string
  category: ProjectCategory
  mode: 'ai' | 'manual'
  prompt: string
  configuration: PrototypeConfiguration
}

const starter: PrototypeConfiguration = {
  modelType: 'Mobile Robot',
  material: 'Aluminium',
  length: 300,
  width: 180,
  height: 120,
  jointCount: 3,
  linkLength: 100,
  jointAngle: 35,
}

function interpretPromptFallback(prompt: string, category: string): PrototypeConfiguration {
  const text = prompt.toLowerCase()
  const modelType = /arm|gripper|pick|reach/.test(text)
    ? 'Robotic Arm'
    : /gear|transmission|tooth/.test(text)
      ? 'Mechanical Gear'
      : /beam|bridge|structure/.test(text)
        ? 'Beam'
        : /shaft|axle/.test(text)
          ? 'Shaft'
          : /wheel|mobile|obstacle|avoid|rover|robot/.test(text)
            ? 'Mobile Robot'
            : category === 'Robotics'
              ? 'Mobile Robot'
              : 'Mechanical Assembly'
  const material = /carbon/.test(text)
    ? 'Carbon Fibre'
    : /plastic|polymer/.test(text)
      ? 'Plastic'
      : /steel/.test(text)
        ? 'Steel'
        : /titanium/.test(text)
          ? 'Titanium'
          : 'Aluminium'
  const dimension = (regex: RegExp, fallback: number) => {
    const match = text.match(regex)
    return match ? Math.max(10, Math.min(2000, Number(match[1]))) : fallback
  }
  return {
    ...starter,
    modelType,
    material,
    length: dimension(/(?:length|long)\s*(?:of|:|=)?\s*(\d+)/, starter.length),
    width: dimension(/(?:width|wide)\s*(?:of|:|=)?\s*(\d+)/, starter.width),
    height: dimension(/(?:height|tall)\s*(?:of|:|=)?\s*(\d+)/, starter.height),
    jointCount: dimension(/(\d+)\s*(?:joint|axis)/, starter.jointCount),
    linkLength: dimension(/link\s*(?:length)?\s*(?:of|:|=)?\s*(\d+)/, starter.linkLength),
    jointAngle: dimension(/angle\s*(?:of|:|=)?\s*(\d+)/, starter.jointAngle),
  }
}

export default function ProjectWizard({
  onBack,
  onCreate,
}: {
  onBack: () => void
  onCreate: (data: WizardData) => void
}) {
  const [mode, setMode] = useState<'ai' | 'manual' | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<ProjectCategory>('Robotics')
  const [prompt, setPrompt] = useState('')
  const [configuration, setConfiguration] = useState(starter)
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [aiNotice, setAiNotice] = useState<string | null>(null)
  const [aiSource, setAiSource] = useState<'llm' | 'fallback' | 'manual'>('manual')
  const [refinePrompt, setRefinePrompt] = useState('')
  const [pendingRefine, setPendingRefine] = useState<{
    nextConfig: PrototypeConfiguration
    summary: string
    changedFields: string[]
  } | null>(null)

  async function handleRefine() {
    if (!refinePrompt.trim()) return
    setBusy(true)
    setAiNotice(null)
    try {
      const res = await refinePrototypeConfig({
        prompt: refinePrompt.trim(),
        currentSpec: configuration as unknown as Record<string, unknown>,
        category,
      })
      const spec = res.spec
      setPendingRefine({
        nextConfig: {
          modelType: String(spec.modelType ?? configuration.modelType),
          material: String(spec.material ?? configuration.material),
          length: Math.max(10, Number(spec.length ?? configuration.length)),
          width: Math.max(10, Number(spec.width ?? configuration.width)),
          height: Math.max(10, Number(spec.height ?? configuration.height)),
          jointCount: Math.max(1, Number(spec.jointCount ?? configuration.jointCount)),
          linkLength: Math.max(20, Number(spec.linkLength ?? configuration.linkLength)),
          jointAngle: Number(spec.jointAngle ?? configuration.jointAngle),
        },
        summary: res.diff.summary,
        changedFields: res.diff.changedFields,
      })
    } catch (err) {
      setAiNotice(err instanceof Error ? err.message : 'Refinement failed')
    } finally {
      setBusy(false)
    }
  }

  async function handleContinue() {
    if (step === 2 && mode === 'ai') {
      setBusy(true)
      setAiNotice(null)
      try {
        const res = await generatePrototypeConfig(prompt || description || name || 'Mobile Robot', category)
        setConfiguration({
          modelType: String(res.modelType ?? starter.modelType),
          material: String(res.material ?? starter.material),
          length: Math.max(10, Number(res.length ?? starter.length)),
          width: Math.max(10, Number(res.width ?? starter.width)),
          height: Math.max(10, Number(res.height ?? starter.height)),
          jointCount: Math.max(1, Number(res.jointCount ?? starter.jointCount)),
          linkLength: Math.max(20, Number(res.linkLength ?? starter.linkLength)),
          jointAngle: Number(res.jointAngle ?? starter.jointAngle),
        })
        if (!description.trim() && typeof res.description === 'string') {
          setDescription(res.description)
        }
        setAiSource('llm')
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI provider unavailable'
        setConfiguration(interpretPromptFallback(prompt, category))
        setAiSource('fallback')
        setAiNotice(
          `Backend LLM unavailable (${msg}). Using deterministic starter configuration — you can edit parameters in the 3D workspace.`,
        )
      } finally {
        setBusy(false)
      }
      setStep(3)
      return
    }
    setAiSource(mode === 'ai' ? 'fallback' : 'manual')
    setStep(step + 1)
  }

  function submit() {
    onCreate({
      name: name.trim() || 'Untitled Prototype',
      description: description.trim() || prompt.trim(),
      category,
      mode: mode ?? 'manual',
      prompt,
      configuration,
    })
  }

  return (
    <main className="sf-page">
      <header className="sf-top">
        <button className="sf-ghost" onClick={onBack}>
          ← Dashboard
        </button>
        <span>New Prototype</span>
        <span className="sf-step">Step {step} / 3</span>
      </header>
      <section className="sf-card sf-wizard">
        <p className="sf-eyebrow">PROJECT SETUP</p>
        <h1>Create your prototype</h1>
        <p className="sf-muted">Start with an AI prompt or configure engineering parameters manually.</p>
        {step === 1 && (
          <div className="sf-mode-grid">
            <button
              className={`sf-mode ${mode === 'ai' ? 'selected' : ''}`}
              onClick={() => setMode('ai')}
            >
              <span className="sf-icon">✦</span>
              <h3>AI-assisted</h3>
              <p>Describe what you want to build. SimuForge&apos;s backend LLM generates a structured prototype configuration.</p>
              <b>Idea → Prototype</b>
            </button>
            <button
              className={`sf-mode ${mode === 'manual' ? 'selected' : ''}`}
              onClick={() => setMode('manual')}
            >
              <span className="sf-icon">⌘</span>
              <h3>Manual setup</h3>
              <p>Choose a model type, dimensions and material to define your prototype.</p>
              <b>Parameters → Prototype</b>
            </button>
          </div>
        )}
        {step === 2 && (
          <div className="sf-form-grid">
            <label>
              Project name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Warehouse obstacle rover"
              />
            </label>
            <label>
              Category
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {[
                  'Robotics',
                  'Mechanical',
                  'Structural',
                  'Product Design',
                  'Electronics',
                  'Aerospace',
                  'Research',
                  'General Prototype',
                ].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="sf-full">
              Project description
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is the purpose and goal?"
                rows={3}
              />
            </label>
            {mode === 'ai' ? (
              <label className="sf-full">
                Describe your prototype
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={5}
                  placeholder="Example: A 3-DOF robotic arm using lightweight aluminium links, 300 mm reach…"
                />
              </label>
            ) : (
              <div className="sf-full sf-form-grid">
                <label>
                  Prototype type
                  <select
                    value={configuration.modelType}
                    onChange={(e) => setConfiguration({ ...configuration, modelType: e.target.value })}
                  >
                    {[
                      'Mobile Robot',
                      'Robotic Arm',
                      'Robot Gripper',
                      'Mechanical Gear',
                      'Beam',
                      'Shaft',
                      'Mechanical Assembly',
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Material
                  <select
                    value={configuration.material}
                    onChange={(e) => setConfiguration({ ...configuration, material: e.target.value })}
                  >
                    {[
                      'Aluminium',
                      'Steel',
                      'Stainless Steel',
                      'Titanium',
                      'Plastic',
                      'Carbon Fibre',
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                {(['length', 'width', 'height'] as const).map((k) => (
                  <label key={k}>
                    {k[0].toUpperCase() + k.slice(1)} (mm)
                    <input
                      type="number"
                      min={10}
                      value={configuration[k]}
                      onChange={(e) => setConfiguration({ ...configuration, [k]: Number(e.target.value) })}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
        {step === 3 && (
          <div className="sf-summary">
            <div>
              <b>Project</b>
              <span>{name || 'Untitled Prototype'}</span>
            </div>
            <div>
              <b>Mode</b>
              <span>
                {mode === 'ai'
                  ? aiSource === 'llm'
                    ? 'AI-assisted (Live LLM)'
                    : 'AI-assisted (Starter fallback)'
                  : 'Manual configuration'}
              </span>
            </div>
            <div>
              <b>Category</b>
              <span>{category}</span>
            </div>
            <div>
              <b>Prototype</b>
              <span>{configuration.modelType}</span>
            </div>
            <div>
              <b>Material</b>
              <span>{configuration.material}</span>
            </div>
            <div>
              <b>Dimensions</b>
              <span>
                {configuration.length} × {configuration.width} × {configuration.height} mm
              </span>
            </div>
            {aiNotice && <p className="sf-note">{aiNotice}</p>}
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #1e293b' }}>
              <label style={{ display: 'block', marginBottom: 6, fontSize: 12, color: '#94a3b8' }}>
                Iterative AI Refinement (e.g. &ldquo;increase wheel diameter&rdquo;, &ldquo;strengthen base with steel&rdquo;)
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={refinePrompt}
                  onChange={(e) => setRefinePrompt(e.target.value)}
                  placeholder="Describe a design refinement…"
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="sf-ghost"
                  disabled={busy || !refinePrompt.trim()}
                  onClick={() => void handleRefine()}
                >
                  Preview Diff
                </button>
              </div>
              {pendingRefine && (
                <div className="sf-note" style={{ marginTop: 8 }}>
                  <strong>{pendingRefine.summary}</strong>
                  <div style={{ fontSize: 12, marginTop: 4 }}>
                    Changed: {pendingRefine.changedFields.length ? pendingRefine.changedFields.join(', ') : 'parameters'} ·{' '}
                    {pendingRefine.nextConfig.material} · {pendingRefine.nextConfig.length}×{pendingRefine.nextConfig.width}×{pendingRefine.nextConfig.height} mm
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button
                      type="button"
                      className="sf-primary"
                      onClick={() => {
                        setConfiguration(pendingRefine.nextConfig)
                        setPendingRefine(null)
                        setRefinePrompt('')
                      }}
                    >
                      Apply Refinement
                    </button>
                    <button type="button" className="sf-ghost" onClick={() => setPendingRefine(null)}>
                      Discard
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        <div className="sf-actions">
          <button
            className="sf-ghost"
            disabled={busy}
            onClick={() => (step === 1 ? onBack() : setStep(step - 1))}
          >
            Back
          </button>
          {step < 3 ? (
            <button
              className="sf-primary"
              disabled={(step === 1 && !mode) || busy}
              onClick={() => void handleContinue()}
            >
              {busy ? 'Generating with AI…' : 'Continue →'}
            </button>
          ) : (
            <button className="sf-primary" onClick={submit}>
              Create &amp; open workspace →
            </button>
          )}
        </div>
      </section>
    </main>
  )
}
