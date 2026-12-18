import { useState, useRef, useEffect } from 'react'
import {
  ArrowLeft,
  Axis3d,
  Box,
  Camera,
  Check,
  Circle,
  Cog,
  Cone,
  Cpu,
  Cylinder,
  Download,
  Grid3x3,
  Layers,
  Magnet,
  Maximize2,
  MousePointer,
  Move,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Torus,
  Undo2,
  Upload,
  Wrench,
} from 'lucide-react'
import { useWorkspaceStore } from '../../store/useWorkspaceStore'
import { exportSceneJson, exportSceneMesh } from '../../services/export'
import type {
  CameraPreset,
  PrimitiveKind,
  RenderMode,
  TransformMode,
} from '../../types/workspace'

interface ViewportToolbarProps {
  projectName: string
  projectCategory?: string
  onBack?: () => void
  onSaveWorkspace: () => void
  saveNotice: string | null
}

const PRIMITIVE_OPTIONS: {
  kind: PrimitiveKind
  label: string
  category: string
  icon: typeof Box
}[] = [
  { kind: 'box', label: 'Box / Block', category: 'Primitive', icon: Box },
  { kind: 'cylinder', label: 'Cylinder', category: 'Primitive', icon: Cylinder },
  { kind: 'sphere', label: 'Sphere', category: 'Primitive', icon: Circle },
  { kind: 'cone', label: 'Cone', category: 'Primitive', icon: Cone },
  { kind: 'torus', label: 'Torus / Ring', category: 'Primitive', icon: Torus },
  { kind: 'plane', label: 'Plane / Plate', category: 'Primitive', icon: Layers },
  { kind: 'capsule', label: 'Capsule', category: 'Primitive', icon: Cylinder },
  { kind: 'beam', label: 'I-Beam', category: 'Structural', icon: Wrench },
  { kind: 'shaft', label: 'Drive Shaft', category: 'Mechanical', icon: Cylinder },
  { kind: 'gear', label: 'Spur Gear', category: 'Mechanical', icon: Cog },
  { kind: 'robotic-arm', label: 'Robotic Arm', category: 'Assembly', icon: Cpu },
  { kind: 'vehicle', label: '4-Wheel Vehicle', category: 'Assembly', icon: Cpu },
]

function ViewportToolbar({
  projectName,
  projectCategory,
  onBack,
  onSaveWorkspace,
  saveNotice,
}: ViewportToolbarProps) {
  const transformMode = useWorkspaceStore((s) => s.transformMode)
  const viewport = useWorkspaceStore((s) => s.viewport)
  const dirty = useWorkspaceStore((s) => s.dirty)
  const objects = useWorkspaceStore((s) => s.objects)
  const canUndo = useWorkspaceStore((s) => s.past.length > 0)
  const canRedo = useWorkspaceStore((s) => s.future.length > 0)

  const setTransformMode = useWorkspaceStore((s) => s.setTransformMode)
  const setRenderMode = useWorkspaceStore((s) => s.setRenderMode)
  const toggleGrid = useWorkspaceStore((s) => s.toggleGrid)
  const toggleAxes = useWorkspaceStore((s) => s.toggleAxes)
  const toggleSnapToGrid = useWorkspaceStore((s) => s.toggleSnapToGrid)
  const toggleCameraProjection = useWorkspaceStore((s) => s.toggleCameraProjection)
  const addObject = useWorkspaceStore((s) => s.addObject)
  const requestCameraPreset = useWorkspaceStore((s) => s.requestCameraPreset)
  const undo = useWorkspaceStore((s) => s.undo)
  const redo = useWorkspaceStore((s) => s.redo)
  const initializeWorkspace = useWorkspaceStore((s) => s.initializeWorkspace)

  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const environment = useWorkspaceStore((s) => s.environment)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const exportMenuRef = useRef<HTMLDivElement | null>(null)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setAddMenuOpen(false)
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  function handleImportScene(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setImportError(null)
    if (!file.name.toLowerCase().endsWith('.json')) {
      setImportError('Unsupported file format. Please select a .json scene file.')
      event.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result))
        const importedObjects = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.objects)
            ? parsed.objects
            : Array.isArray(parsed?.workspaceEdits?.scene?.objects)
              ? parsed.workspaceEdits.scene.objects
              : null
        if (!importedObjects || !importedObjects.every((o: unknown) => o && typeof o === 'object' && 'kind' in o && 'transform' in o)) {
          setImportError('Invalid SimuForge scene JSON: missing valid objects array.')
          return
        }
        initializeWorkspace(undefined, {
          jointAngles: [],
          linkLengths: [],
          linkMaterials: [],
          scene: { objects: importedObjects, viewport },
        })
      } catch {
        setImportError('Failed to parse JSON file. Ensure it is valid UTF-8 JSON.')
      }
    }
    reader.readAsText(file)
    event.target.value = ''
  }

  const transformTools: {
    mode: TransformMode
    label: string
    shortcut: string
    icon: typeof MousePointer
  }[] = [
    { mode: 'select', label: 'Select', shortcut: 'Q', icon: MousePointer },
    { mode: 'translate', label: 'Move', shortcut: 'W', icon: Move },
    { mode: 'rotate', label: 'Rotate', shortcut: 'E', icon: RotateCw },
    { mode: 'scale', label: 'Scale', shortcut: 'R', icon: Maximize2 },
  ]

  const renderModes: { mode: RenderMode; label: string }[] = [
    { mode: 'solid', label: 'Solid' },
    { mode: 'wireframe', label: 'Wire' },
    { mode: 'overlay', label: 'Overlay' },
  ]

  const cameraPresets: { preset: CameraPreset; label: string }[] = [
    { preset: 'iso', label: 'Iso' },
    { preset: 'top', label: 'Top' },
    { preset: 'bottom', label: 'Bot' },
    { preset: 'front', label: 'Front' },
    { preset: 'back', label: 'Back' },
    { preset: 'left', label: 'Left' },
    { preset: 'right', label: 'Right' },
    { preset: 'frame', label: 'Frame' },
    { preset: 'reset', label: 'Reset' },
  ]

  return (
    <header className="cad-toolbar">
      {/* Left: Navigation & Project Title */}
      <div className="cad-toolbar-group">
        {onBack && (
          <button
            type="button"
            className="cad-btn"
            onClick={onBack}
            title="Back to Dashboard"
          >
            <ArrowLeft size={15} />
            <span>Dashboard</span>
          </button>
        )}

        <div className="cad-project-badge">
          <div className="cad-brand-mark">S</div>
          <div>
            <strong>{projectName}</strong>
            <span>{projectCategory || '3D CAD Workspace'}</span>
          </div>
        </div>
      </div>

      {/* Center: Modeling Tools */}
      <div className="cad-toolbar-center">
        {/* Add Object Dropdown */}
        <div className="cad-dropdown-wrapper" ref={menuRef}>
          <button
            type="button"
            className="cad-btn cad-btn-accent"
            onClick={() => setAddMenuOpen((prev) => !prev)}
          >
            <Plus size={15} />
            <span>Add Object</span>
          </button>

          {addMenuOpen && (
            <div className="cad-dropdown-menu">
              <div className="cad-dropdown-header">CREATE COMPONENT</div>
              {PRIMITIVE_OPTIONS.map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.kind}
                    type="button"
                    className="cad-dropdown-item"
                    onClick={() => {
                      addObject(item.kind)
                      setAddMenuOpen(false)
                    }}
                  >
                    <Icon size={15} />
                    <span>{item.label}</span>
                    <small>{item.category}</small>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="cad-divider" />

        {/* Transform Tools */}
        <div className="cad-segmented" role="group" aria-label="Transform tools">
          {transformTools.map((tool) => {
            const Icon = tool.icon
            const active = transformMode === tool.mode
            return (
              <button
                key={tool.mode}
                type="button"
                className={`cad-seg-btn ${active ? 'active' : ''}`}
                onClick={() => setTransformMode(tool.mode)}
                title={`${tool.label} (${tool.shortcut})`}
              >
                <Icon size={14} />
                <span>{tool.label}</span>
              </button>
            )
          })}
        </div>

        <div className="cad-divider" />

        {/* Render Modes */}
        <div className="cad-segmented" role="group" aria-label="Render mode">
          <span className="cad-seg-prefix" title="Shading Mode">
            <Layers size={13} />
          </span>
          {renderModes.map((item) => (
            <button
              key={item.mode}
              type="button"
              className={`cad-seg-btn ${
                viewport.renderMode === item.mode ? 'active' : ''
              }`}
              onClick={() => setRenderMode(item.mode)}
              title={`Render mode: ${item.label}`}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`cad-seg-btn ${viewport.cameraProjection === 'orthographic' ? 'active' : ''}`}
          onClick={toggleCameraProjection}
          title="Toggle Perspective / Orthographic (P)"
        >
          <span>{viewport.cameraProjection === 'orthographic' ? 'Ortho' : 'Persp'}</span>
        </button>

        <div className="cad-divider" />

        {/* Viewport Helpers */}
        <div className="cad-segmented" role="group" aria-label="Viewport aids">
          <button
            type="button"
            className={`cad-seg-btn ${viewport.showGrid ? 'active' : ''}`}
            onClick={toggleGrid}
            title="Toggle Grid"
          >
            <Grid3x3 size={14} />
            <span>Grid</span>
          </button>
          <button
            type="button"
            className={`cad-seg-btn ${viewport.showAxes ? 'active' : ''}`}
            onClick={toggleAxes}
            title="Toggle XYZ Axes"
          >
            <Axis3d size={14} />
            <span>Axes</span>
          </button>
          <button
            type="button"
            className={`cad-seg-btn ${viewport.snapToGrid ? 'active' : ''}`}
            onClick={toggleSnapToGrid}
            title="Toggle Grid & Angle Snap"
          >
            <Magnet size={14} />
            <span>Snap</span>
          </button>
        </div>

        <div className="cad-divider" />

        {/* Undo / Redo */}
        <div className="cad-segmented" role="group" aria-label="History">
          <button
            type="button"
            className="cad-seg-btn"
            disabled={!canUndo}
            onClick={undo}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="cad-seg-btn"
            disabled={!canRedo}
            onClick={redo}
            title="Redo (Ctrl+Y)"
          >
            <Redo2 size={14} />
          </button>
        </div>

        <div className="cad-divider" />

        {/* Import / Export */}
        <input
          ref={importInputRef}
          type="file"
          accept=".json"
          style={{ display: 'none' }}
          onChange={handleImportScene}
        />
        <button
          type="button"
          className="cad-btn"
          onClick={() => importInputRef.current?.click()}
          title="Import Scene JSON"
        >
          <Upload size={14} />
          <span>Import</span>
        </button>

        <div className="cad-dropdown-wrapper" ref={exportMenuRef}>
          <button
            type="button"
            className="cad-btn"
            onClick={() => setExportMenuOpen((prev) => !prev)}
            title="Export 3D Model"
          >
            <Download size={14} />
            <span>Export</span>
          </button>
          {exportMenuOpen && (
            <div className="cad-dropdown-menu">
              <div className="cad-dropdown-header">EXPORT 3D FORMAT</div>
              <button
                type="button"
                className="cad-dropdown-item"
                onClick={() => {
                  void exportSceneMesh(objects, 'stl')
                  setExportMenuOpen(false)
                }}
              >
                <span>STL Mesh (.stl)</span>
                <small>3D Print</small>
              </button>
              <button
                type="button"
                className="cad-dropdown-item"
                onClick={() => {
                  void exportSceneMesh(objects, 'obj')
                  setExportMenuOpen(false)
                }}
              >
                <span>Wavefront OBJ (.obj)</span>
                <small>CAD</small>
              </button>
              <button
                type="button"
                className="cad-dropdown-item"
                onClick={() => {
                  exportSceneJson(objects, environment)
                  setExportMenuOpen(false)
                }}
              >
                <span>Scene JSON (.json)</span>
                <small>SimuForge</small>
              </button>
              <button
                type="button"
                className="cad-dropdown-item"
                onClick={() => {
                  void exportSceneMesh(objects, 'gltf')
                  setExportMenuOpen(false)
                }}
              >
                <span>glTF Binary (.glb)</span>
                <small>3D Web</small>
              </button>
            </div>
          )}
        </div>

        <div className="cad-divider" />

        {/* Camera Presets */}
        <div className="cad-segmented" role="group" aria-label="Camera presets">
          <span className="cad-seg-prefix" title="Camera Views">
            <Camera size={13} />
          </span>
          {cameraPresets.map((item) => (
            <button
              key={item.preset}
              type="button"
              className="cad-seg-btn"
              onClick={() => requestCameraPreset(item.preset)}
              title={`Camera ${item.label} view`}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Save Status */}
      <div className="cad-toolbar-group">
        {importError && (
          <span className="cad-save-status dirty" role="alert" title={importError}>
            {importError}
          </span>
        )}
        {saveNotice ? (
          <span className="cad-save-status saved">
            <Check size={13} />
            {saveNotice}
          </span>
        ) : (
          <span className={`cad-save-status ${dirty ? 'dirty' : ''}`}>
            {dirty ? 'Unsaved edits' : 'Synced'}
          </span>
        )}

        <button
          type="button"
          className="cad-btn cad-btn-primary"
          onClick={onSaveWorkspace}
        >
          <Save size={14} />
          <span>Save Scene</span>
        </button>
      </div>
    </header>
  )
}

export default ViewportToolbar
