import { useEffect, useState } from 'react'
import type { Project } from '../types/project'
import type { AnalysisIssue } from '../types/analysis'
import type { PrimitiveKind, SceneObject } from '../types/workspace'
import { fetchHealth, sendCopilotMessage, type CopilotAction, type HealthResponse } from '../services/api'
import { useWorkspaceStore } from '../store/useWorkspaceStore'
import { createId } from '../utils/id'

interface Message {
  role: 'user' | 'assistant'
  text: string
  structuredObjects?: SceneObject[]
  structuredActions?: CopilotAction[]
  isError?: boolean
}

const VALID_KINDS = new Set<PrimitiveKind>([
  'box',
  'cylinder',
  'sphere',
  'cone',
  'torus',
  'plane',
  'capsule',
  'beam',
  'shaft',
  'gear',
  'robotic-arm',
  'vehicle',
])

const MATERIAL_COLORS: Record<string, string> = {
  Aluminium: '#94a3b8',
  Steel: '#64748b',
  'Stainless Steel': '#cbd5e1',
  Titanium: '#78716c',
  Plastic: '#3b82f6',
  'Carbon Fibre': '#1e293b',
}

function toSceneObjects(rawObjects: Array<Record<string, unknown>>): SceneObject[] {
  return rawObjects.map((raw, idx) => {
    const rawKind = String(raw.kind ?? 'box').toLowerCase() as PrimitiveKind
    const kind: PrimitiveKind = VALID_KINDS.has(rawKind) ? rawKind : 'box'
    const material = String(raw.material ?? 'Aluminium')
    const pos = Array.isArray(raw.position) && raw.position.length === 3
      ? (raw.position.map(Number) as [number, number, number])
      : ([idx * 0.4, 0.6, 0] as [number, number, number])
    const rot = Array.isArray(raw.rotation) && raw.rotation.length === 3
      ? (raw.rotation.map(Number) as [number, number, number])
      : ([0, 0, 0] as [number, number, number])
    const scale = Array.isArray(raw.scale) && raw.scale.length === 3
      ? (raw.scale.map(Number) as [number, number, number])
      : ([1, 1, 1] as [number, number, number])
    const dims = (raw.dimensionsMm as Record<string, unknown> | undefined) ?? {}
    return {
      id: createId('obj'),
      name: String(raw.name ?? `AI ${kind} ${idx + 1}`),
      kind,
      role: 'prototype' as const,
      material,
      colorOverride: MATERIAL_COLORS[material] ?? '#94a3b8',
      roughness: material === 'Plastic' ? 0.55 : 0.35,
      metalness: material === 'Plastic' ? 0.1 : 0.7,
      opacity: 1,
      emissive: '#000000',
      visible: true,
      locked: false,
      transform: { position: pos, rotation: rot, scale },
      dimensions: {
        width: Number(dims.width ?? 120),
        height: Number(dims.height ?? 80),
        depth: Number(dims.depth ?? 120),
        radius: Number(dims.radius ?? 60),
        tubeRadius: Number(dims.tubeRadius ?? 20),
        teeth: Number(dims.teeth ?? 16),
      },
      ...(kind === 'robotic-arm'
        ? {
            roboticArm: {
              jointAngles: [0, 25, -20],
              linkLengths: [120, 100, 90],
              linkMaterials: [material, material, material],
              jointLimits: [
                { min: -160, max: 160 },
                { min: -120, max: 120 },
                { min: -140, max: 140 },
              ],
            },
          }
        : {}),
    }
  })
}

const QUICK_PROMPTS = [
  'Design a 3-DOF robotic arm on a sturdy base and output structured 3D objects.',
  'Analyze the current scene and explain any mechanical or collision risks.',
  'Explain the latest simulation results and recommend engineering improvements.',
]

export default function CopilotLab({
  project,
  issues,
  onApplyObjects,
  onBack,
}: {
  project: Project
  issues: AnalysisIssue[]
  onApplyObjects?: (objects: SceneObject[], note?: string) => void
  onBack: () => void
}) {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: `Project context loaded: ${project.name} (${project.category}). Ask for 3D prototype generation, robotics design, physics result interpretation, or mechanical improvements.`,
    },
  ])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchHealth().then((res) => {
      if (!cancelled) setHealth(res)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const sceneObjects = project.workspaceEdits?.scene?.objects ?? []
  const latestSim = project.simulationHistory.at(-1) ?? null

  async function send(overrideText?: string) {
    const text = (overrideText ?? input).trim()
    if (!text || busy) return
    if (!overrideText) setInput('')

    const history = messages
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.text }))

    setMessages((prev) => [...prev, { role: 'user', text }])
    setBusy(true)

    try {
      const response = await sendCopilotMessage({
        message: text,
        history,
        project,
        objects: sceneObjects,
        environment: project.environment,
        issues,
        simulation: latestSim,
      })
      const parsedObjects = response.structured?.objects?.length
        ? toSceneObjects(response.structured.objects)
        : undefined
      const parsedActions = response.structured?.actions?.length
        ? response.structured.actions
        : undefined
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: response.reply,
          structuredObjects: parsedObjects,
          structuredActions: parsedActions,
        },
      ])
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Failed to reach AI copilot.'
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `AI Copilot Error: ${detail}`,
          isError: true,
        },
      ])
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="sf-page">
      <header className="sf-top">
        <button className="sf-ghost" onClick={onBack}>
          ← Workspace
        </button>
        <span>AI Engineering Copilot</span>
        <span className="sf-status">
          {health?.aiConfigured ? `AI: ${health.aiProvider?.toUpperCase()}` : 'AI Key Required'}
        </span>
      </header>
      <section className="sf-card">
        <p className="sf-eyebrow">LLM ENGINEERING ASSISTANT</p>
        <h1>SimuForge AI Copilot</h1>
        <p className="sf-muted">
          Connected to backend LLM provider with full scene, environment, analysis, and physics simulation context.
        </p>

        {health && !health.aiConfigured && (
          <div className="sf-note" role="status">
            <strong>Missing AI Credentials:</strong> No LLM API key is configured on the backend. Add{' '}
            <code>AI_PROVIDER=openai</code> (with <code>OPENAI_API_KEY</code>),{' '}
            <code>AI_PROVIDER=anthropic</code> (with <code>ANTHROPIC_API_KEY</code>), or{' '}
            <code>AI_PROVIDER=gemini</code> (with <code>GEMINI_API_KEY</code>) to{' '}
            <code>backend/.env</code> and restart the API server.
          </div>
        )}

        <div className="sf-buttons" style={{ marginBottom: 14 }}>
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="sf-btn-sm"
              disabled={busy}
              onClick={() => void send(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <div className="sf-chat">
          <div className="sf-chat-messages">
            {messages.map((m, i) => (
              <div className={`sf-chat-message ${m.role}`} key={`${i}-${m.role}`}>
                <b>{m.role === 'assistant' ? 'AI Copilot' : 'You'}</b>
                <p>{m.text}</p>
                {m.structuredObjects && m.structuredObjects.length > 0 && onApplyObjects && (
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="sf-primary"
                      onClick={() =>
                        onApplyObjects(
                          m.structuredObjects!,
                          `Added ${m.structuredObjects!.length} AI-generated object(s)`,
                        )
                      }
                    >
                      + Add {m.structuredObjects.length} Generated Object(s) to 3D Scene
                    </button>
                  </div>
                )}
                {m.structuredActions && m.structuredActions.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="sf-ghost"
                      onClick={() => {
                        const store = useWorkspaceStore.getState()
                        store.captureHistory()
                        for (const act of m.structuredActions!) {
                          const targetId = act.objectId || store.selectedObjectId || store.objects[0]?.id
                          if (!targetId) continue
                          if (act.type === 'set_joint_angle' && act.jointIndex != null && act.angleDeg != null) {
                            store.updateArmJointAngle(targetId, Math.max(0, act.jointIndex - 1), act.angleDeg)
                          } else if (act.type === 'move_object' && act.position) {
                            store.updateObjectTransform(targetId, { position: act.position })
                          } else if (act.type === 'set_material' && act.material) {
                            store.updateObjectMeta(targetId, { material: act.material, colorOverride: null })
                          }
                        }
                      }}
                    >
                      Confirm &amp; Apply {m.structuredActions.length} Scene Edit(s)
                    </button>
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <div className="sf-chat-message assistant">
                <b>AI Copilot</b>
                <p>Thinking with project &amp; physics context…</p>
              </div>
            )}
          </div>
          <div className="sf-chat-input">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about this prototype, request 3D parts, or analyze simulation results…"
              rows={2}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
            />
            <button className="sf-primary" disabled={busy || !input.trim()} onClick={() => void send()}>
              {busy ? 'Sending…' : 'Send'}
            </button>
          </div>
        </div>
      </section>
    </main>
  )
}
