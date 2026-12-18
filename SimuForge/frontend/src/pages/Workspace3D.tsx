import { useEffect, useState } from 'react'
import '../App.css'
import type { PrototypeConfiguration } from './PrototypeConfig'
import type { WorkspaceEdits } from '../types/workspace'
import { useWorkspaceStore } from '../store/useWorkspaceStore'
import ViewportToolbar from '../components/workspace/ViewportToolbar'
import SceneHierarchy from '../components/workspace/SceneHierarchy'
import PropertiesInspector from '../components/workspace/PropertiesInspector'
import Viewport3D from '../scene/Viewport3D'

export type { WorkspaceEdits }

interface Workspace3DProps {
  projectId?: string
  projectName?: string
  projectCategory?: string
  configuration?: PrototypeConfiguration
  initialEdits?: WorkspaceEdits
  onSave?: (edits: WorkspaceEdits) => void
  onBack?: () => void
}

function Workspace3D({
  projectId,
  projectName = 'Untitled Prototype',
  projectCategory,
  configuration,
  initialEdits,
  onSave,
  onBack,
}: Workspace3DProps) {
  const initializeWorkspace = useWorkspaceStore((s) => s.initializeWorkspace)
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId)
  const buildWorkspaceEdits = useWorkspaceStore((s) => s.buildWorkspaceEdits)
  const markSaved = useWorkspaceStore((s) => s.markSaved)
  const setTransformMode = useWorkspaceStore((s) => s.setTransformMode)
  const selectedObjectId = useWorkspaceStore((s) => s.selectedObjectId)
  const duplicateObject = useWorkspaceStore((s) => s.duplicateObject)
  const deleteObject = useWorkspaceStore((s) => s.deleteObject)
  const requestCameraPreset = useWorkspaceStore((s) => s.requestCameraPreset)
  const toggleCameraProjection = useWorkspaceStore((s) => s.toggleCameraProjection)
  const undo = useWorkspaceStore((s) => s.undo)
  const redo = useWorkspaceStore((s) => s.redo)

  const [saveNotice, setSaveNotice] = useState<string | null>(null)
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [bottomOpen, setBottomOpen] = useState(true)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const objects = useWorkspaceStore((s) => s.objects)
  const environment = useWorkspaceStore((s) => s.environment)

  useEffect(() => {
    setActiveProjectId(projectId ?? null)
    initializeWorkspace(configuration, initialEdits)
  }, [projectId, configuration, initialEdits, initializeWorkspace, setActiveProjectId])

  // Keyboard shortcuts for CAD tools (Q/W/E/R + Delete)
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      const key = event.key.toLowerCase()
            // Undo / Redo keyboard shortcuts
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z') {
          event.preventDefault()

          if (event.shiftKey) {
            redo()
          } else {
            undo()
          }

          return
        }

        if (key === 'y') {
          event.preventDefault()
          redo()
          return
        }

        if (key === 'd' && selectedObjectId) {
          event.preventDefault()
          duplicateObject(selectedObjectId)
          return
        }
      }
      if (key === 'q') setTransformMode('select')
      else if (key === 'w') setTransformMode('translate')
      else if (key === 'e') setTransformMode('rotate')
      else if (key === 'r') setTransformMode('scale')
      else if (key === 'f') requestCameraPreset('frame')
      else if (key === 'p') toggleCameraProjection()
      else if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        selectedObjectId
      ) {
        deleteObject(selectedObjectId)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [setTransformMode, deleteObject, duplicateObject, requestCameraPreset, toggleCameraProjection, selectedObjectId, undo, redo])

  function handleSaveWorkspace() {
    if (!onSave) return
    const edits = buildWorkspaceEdits()
    onSave(edits)
    markSaved()
    setSaveNotice('Saved')
    window.setTimeout(() => setSaveNotice(null), 2200)
  }

  return (
    <div className={`cad-workbench ${theme === 'light' ? 'sf-theme-light' : ''}`}>
      <ViewportToolbar
        projectName={projectName}
        projectCategory={projectCategory}
        onBack={onBack}
        onSaveWorkspace={handleSaveWorkspace}
        saveNotice={saveNotice}
      />

      <div className="cad-workbench-body">
        {leftOpen && <SceneHierarchy />}
        <main className="cad-viewport-stage" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6, padding: '4px 10px', background: '#0c1526', borderBottom: '1px solid #1e293b', fontSize: 11, alignItems: 'center' }}>
            <button type="button" className="cad-mini-btn" onClick={() => setLeftOpen((v) => !v)}>
              {leftOpen ? '◧ Hide Hierarchy' : '◧ Show Hierarchy'}
            </button>
            <button type="button" className="cad-mini-btn" onClick={() => setRightOpen((v) => !v)}>
              {rightOpen ? '◨ Hide Properties' : '◨ Show Properties'}
            </button>
            <button type="button" className="cad-mini-btn" onClick={() => setBottomOpen((v) => !v)}>
              {bottomOpen ? '⬓ Hide Telemetry' : '⬓ Show Telemetry'}
            </button>
            <button type="button" className="cad-mini-btn" style={{ marginLeft: 'auto' }} onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
              {theme === 'dark' ? '☀ Light' : '🌙 Dark'}
            </button>
          </div>
          <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
            <Viewport3D />
          </div>
          {bottomOpen && (
            <div style={{ padding: '6px 12px', background: '#0b1322', borderTop: '1px solid #1e293b', display: 'flex', gap: 18, fontSize: 12, color: '#94a3b8', alignItems: 'center' }}>
              <span><strong style={{ color: '#e2e8f0' }}>{objects.filter((o) => o.visible).length}</strong> visible parts</span>
              <span>Env: <strong style={{ color: '#e2e8f0' }}>{environment.name}</strong> ({environment.obstacles.length} obstacles)</span>
              <span>Gravity: <strong style={{ color: '#e2e8f0' }}>{environment.gravity[1].toFixed(2)} m/s²</strong></span>
              <span>Friction: <strong style={{ color: '#e2e8f0' }}>{(environment.groundFriction ?? 0.75).toFixed(2)}</strong></span>
            </div>
          )}
        </main>
        {rightOpen && <PropertiesInspector />}
      </div>
    </div>
  )
}

export default Workspace3D
