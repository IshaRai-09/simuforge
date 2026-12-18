import { Copy, RotateCcw, Trash2 } from 'lucide-react'
import {
  AVAILABLE_MATERIAL_NAMES,
  estimateMassAndVolume,
  getMaterialColor,
  getMaterialSpec,
} from '../../constants/materials'
import { useWorkspaceStore } from '../../store/useWorkspaceStore'
import type { ObjectDimensions, SceneObject, Vec3 } from '../../types/workspace'

function Vec3Editor({
  label,
  unit,
  values,
  step,
  min,
  onChange,
  onReset,
}: {
  label: string
  unit: string
  values: Vec3
  step: number
  min?: number
  onChange: (next: Vec3) => void
  onReset: () => void
}) {
  const axes = ['X', 'Y', 'Z'] as const

  function handleAxisChange(axisIdx: number, raw: string) {
    if (raw === '' || raw === '-') return
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return
    const safe = min !== undefined ? Math.max(min, parsed) : parsed
    const next: Vec3 = [...values]
    next[axisIdx] = safe
    onChange(next)
  }

  return (
    <div className="prop-block">
      <div className="prop-block-header">
        <span>
          {label} <small>({unit})</small>
        </span>
        <button
          type="button"
          className="cad-mini-btn"
          onClick={onReset}
          title={`Reset ${label}`}
        >
          <RotateCcw size={11} />
        </button>
      </div>

      <div className="vec3-grid">
        {axes.map((axis, idx) => (
          <label key={axis} className={`vec3-field axis-${axis.toLowerCase()}`}>
            <span>{axis}</span>
            <input
              type="number"
              step={step}
              min={min}
              value={values[idx]}
              onChange={(e) => handleAxisChange(idx, e.target.value)}
            />
          </label>
        ))}
      </div>
    </div>
  )
}

function DimensionsEditor({ object }: { object: SceneObject }) {
  const updateObjectDimensions = useWorkspaceStore(
    (s) => s.updateObjectDimensions
  )

  function updateDim(key: keyof ObjectDimensions, raw: string, min = 5, max = 2000) {
    if (raw === '') return
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return
    updateObjectDimensions(object.id, {
      [key]: Math.min(max, Math.max(min, parsed)),
    })
  }

  if (object.kind === 'robotic-arm') return null

  return (
    <div className="inspector-section">
      <h3>Dimensions (mm)</h3>
      <div className="dim-grid">
        {(object.kind === 'box' || object.kind === 'beam') && (
          <>
            <label className="dim-field">
              <span>Width (X)</span>
              <input
                type="number"
                min={5}
                max={2000}
                step={5}
                value={object.dimensions.width}
                onChange={(e) => updateDim('width', e.target.value)}
              />
            </label>
            <label className="dim-field">
              <span>Height (Y)</span>
              <input
                type="number"
                min={5}
                max={2000}
                step={5}
                value={object.dimensions.height}
                onChange={(e) => updateDim('height', e.target.value)}
              />
            </label>
            <label className="dim-field">
              <span>Depth (Z)</span>
              <input
                type="number"
                min={5}
                max={2000}
                step={5}
                value={object.dimensions.depth}
                onChange={(e) => updateDim('depth', e.target.value)}
              />
            </label>
          </>
        )}

        {(object.kind === 'cylinder' ||
          object.kind === 'cone' ||
          object.kind === 'shaft' ||
          object.kind === 'gear') && (
          <>
            <label className="dim-field">
              <span>Radius</span>
              <input
                type="number"
                min={5}
                max={1000}
                step={5}
                value={object.dimensions.radius}
                onChange={(e) => updateDim('radius', e.target.value, 5, 1000)}
              />
            </label>
            <label className="dim-field">
              <span>Height / Length</span>
              <input
                type="number"
                min={5}
                max={2000}
                step={5}
                value={object.dimensions.height}
                onChange={(e) => updateDim('height', e.target.value)}
              />
            </label>
          </>
        )}

        {object.kind === 'gear' && (
          <label className="dim-field">
            <span>Teeth Count</span>
            <input
              type="number"
              min={6}
              max={48}
              step={1}
              value={object.dimensions.teeth}
              onChange={(e) => updateDim('teeth', e.target.value, 6, 48)}
            />
          </label>
        )}

        {object.kind === 'sphere' && (
          <label className="dim-field">
            <span>Radius</span>
            <input
              type="number"
              min={5}
              max={1000}
              step={5}
              value={object.dimensions.radius}
              onChange={(e) => updateDim('radius', e.target.value, 5, 1000)}
            />
          </label>
        )}

        {object.kind === 'torus' && (
          <>
            <label className="dim-field">
              <span>Ring Radius</span>
              <input
                type="number"
                min={10}
                max={1000}
                step={5}
                value={object.dimensions.radius}
                onChange={(e) => updateDim('radius', e.target.value, 10, 1000)}
              />
            </label>
            <label className="dim-field">
              <span>Tube Radius</span>
              <input
                type="number"
                min={3}
                max={400}
                step={2}
                value={object.dimensions.tubeRadius}
                onChange={(e) => updateDim('tubeRadius', e.target.value, 3, 400)}
              />
            </label>
          </>
        )}
      </div>
    </div>
  )
}

function RoboticArmInspector({ object }: { object: SceneObject }) {
  const selectedArmComponent = useWorkspaceStore((s) => s.selectedArmComponent)
  const selectObject = useWorkspaceStore((s) => s.selectObject)
  const updateArmJointAngle = useWorkspaceStore((s) => s.updateArmJointAngle)
  const updateArmLinkLength = useWorkspaceStore((s) => s.updateArmLinkLength)
  const updateArmLinkMaterial = useWorkspaceStore((s) => s.updateArmLinkMaterial)
  const resetArmJoint = useWorkspaceStore((s) => s.resetArmJoint)
  const resetAllArmJoints = useWorkspaceStore((s) => s.resetAllArmJoints)
  const resetAllArmLengths = useWorkspaceStore((s) => s.resetAllArmLengths)
  const resetArmLinkMaterial = useWorkspaceStore((s) => s.resetArmLinkMaterial)
  const resetAllArmMaterials = useWorkspaceStore((s) => s.resetAllArmMaterials)

  const arm = object.roboticArm
  if (!arm) return null

  const selectedJointIndex = selectedArmComponent?.id.startsWith('joint-')
    ? Number(selectedArmComponent.id.replace('joint-', '')) - 1
    : -1

  const selectedLinkIndex = selectedArmComponent?.id.startsWith('link-')
    ? Number(selectedArmComponent.id.replace('link-', '')) - 1
    : -1

  return (
    <>
      {selectedArmComponent && (
        <div className="inspector-section">
          <div className="control-panel-heading">
            <h3>Selected Sub-Component</h3>
            <button
              type="button"
              className="cad-mini-btn"
              onClick={() => selectObject(object.id, null)}
            >
              Clear
            </button>
          </div>

          <div className="selected-component">
            <span className="selected-component-label">
              {selectedArmComponent.id.toUpperCase()}
            </span>
            <h3>{selectedArmComponent.name}</h3>
            <p>{selectedArmComponent.details}</p>
          </div>

          {selectedJointIndex >= 0 &&
            selectedJointIndex < arm.jointAngles.length && (
              <div className="editor-section">
                <div className="editor-value">
                  <span>Joint Rotation</span>
                  <strong>{arm.jointAngles[selectedJointIndex]}°</strong>
                </div>

                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  value={arm.jointAngles[selectedJointIndex]}
                  onChange={(e) =>
                    updateArmJointAngle(
                      object.id,
                      selectedJointIndex,
                      Number(e.target.value)
                    )
                  }
                />

                <div className="range-labels">
                  <span>-180°</span>
                  <span>+180°</span>
                </div>

                <button
                  type="button"
                  className="secondary-button editor-button"
                  onClick={() => resetArmJoint(object.id, selectedJointIndex)}
                >
                  Reset This Joint
                </button>
              </div>
            )}

          {selectedLinkIndex >= 0 &&
            selectedLinkIndex < arm.linkLengths.length && (
              <div className="editor-section">
                <label htmlFor="arm-link-len">Link Length (mm)</label>
                <input
                  id="arm-link-len"
                  className="engineering-input"
                  type="number"
                  min="10"
                  max="500"
                  step="5"
                  value={arm.linkLengths[selectedLinkIndex]}
                  onChange={(e) => {
                    if (e.target.value === '') return
                    const val = Number(e.target.value)
                    if (Number.isFinite(val)) {
                      updateArmLinkLength(object.id, selectedLinkIndex, val)
                    }
                  }}
                />

                <label htmlFor="arm-link-mat">Link Material</label>
                <select
                  id="arm-link-mat"
                  className="engineering-input"
                  value={arm.linkMaterials[selectedLinkIndex]}
                  onChange={(e) =>
                    updateArmLinkMaterial(
                      object.id,
                      selectedLinkIndex,
                      e.target.value
                    )
                  }
                >
                  {AVAILABLE_MATERIAL_NAMES.map((mat) => (
                    <option key={mat} value={mat}>
                      {mat}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="secondary-button editor-button"
                  onClick={() =>
                    resetArmLinkMaterial(object.id, selectedLinkIndex)
                  }
                >
                  Reset Link Material
                </button>
              </div>
            )}
        </div>
      )}

      {/* All Joint Angles */}
      <div className="inspector-section">
        <div className="control-panel-heading">
          <h3>Joint Kinematics</h3>
          <button
            type="button"
            className="cad-mini-btn"
            onClick={() => resetAllArmJoints(object.id)}
          >
            Reset All
          </button>
        </div>

        {arm.jointAngles.map((angle, index) => (
          <div className="joint-control-row" key={index}>
            <div className="joint-control-heading">
              <strong>Joint {index + 1}</strong>
              <span>{angle}°</span>
            </div>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={angle}
              onChange={(e) =>
                updateArmJointAngle(object.id, index, Number(e.target.value))
              }
            />
          </div>
        ))}
      </div>

      {/* Link Summary */}
      <div className="inspector-section">
        <h3>Link Specifications</h3>
        {arm.linkLengths.map((len, index) => (
          <div className="specification-row" key={index}>
            <span>Link {index + 1}</span>
            <strong>
              {len} mm · {arm.linkMaterials[index]}
            </strong>
          </div>
        ))}

        <div className="inspector-btn-row">
          <button
            type="button"
            className="secondary-button"
            onClick={() => resetAllArmLengths(object.id)}
          >
            Reset Lengths
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => resetAllArmMaterials(object.id)}
          >
            Reset Materials
          </button>
        </div>
      </div>
    </>
  )
}

function PropertiesInspector() {
  const objects = useWorkspaceStore((s) => s.objects)
  const selectedObjectId = useWorkspaceStore((s) => s.selectedObjectId)
  const updateObjectTransform = useWorkspaceStore((s) => s.updateObjectTransform)
  const updateObjectMeta = useWorkspaceStore((s) => s.updateObjectMeta)
  const duplicateObject = useWorkspaceStore((s) => s.duplicateObject)
  const deleteObject = useWorkspaceStore((s) => s.deleteObject)

  const selectedObject = objects.find((o) => o.id === selectedObjectId) ?? null

  if (!selectedObject) {
    return (
      <aside className="cad-sidebar-right">
        <div className="cad-panel-header">
          <div>
            <p className="eyebrow">INSPECTOR</p>
            <h2>Properties</h2>
          </div>
        </div>

        <div className="empty-inspector">
          <span className="empty-inspector-icon">◎</span>
          <h3>No object selected</h3>
          <p>
            Click any 3D object in the viewport or select an item from the
            Scene Hierarchy to inspect and transform it.
          </p>
        </div>
      </aside>
    )
  }

  const matSpec = getMaterialSpec(selectedObject.material)
  const { volumeCm3, massKg } = estimateMassAndVolume(
    selectedObject.kind,
    selectedObject.dimensions,
    selectedObject.transform.scale,
    selectedObject.material,
    selectedObject.roboticArm?.linkLengths
  )

  return (
    <aside className="cad-sidebar-right">
      <div className="cad-panel-header">
        <div>
          <p className="eyebrow">MODEL PROPERTIES</p>
          <h2>{selectedObject.kind.toUpperCase()}</h2>
        </div>

        <div className="inspector-header-actions">
          <button
            type="button"
            className="cad-icon-btn"
            title="Duplicate"
            onClick={() => duplicateObject(selectedObject.id)}
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="cad-icon-btn danger"
            title="Delete"
            onClick={() => deleteObject(selectedObject.id)}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="inspector-scroll">
        {/* Identity */}
        <div className="inspector-section">
          <label className="inspector-label" htmlFor="obj-name-input">
            Object Name
          </label>
          <input
            id="obj-name-input"
            className="engineering-input"
            type="text"
            value={selectedObject.name}
            onChange={(e) =>
              updateObjectMeta(selectedObject.id, { name: e.target.value })
            }
          />
        </div>

        {/* Transform */}
        <div className="inspector-section">
          <h3>Transform</h3>

          <Vec3Editor
            label="Position"
            unit="1u = 100mm"
            values={selectedObject.transform.position}
            step={0.1}
            onChange={(position) =>
              updateObjectTransform(selectedObject.id, { position })
            }
            onReset={() =>
              updateObjectTransform(selectedObject.id, { position: [0, 0, 0] })
            }
          />

          <Vec3Editor
            label="Rotation"
            unit="deg"
            values={selectedObject.transform.rotation}
            step={5}
            onChange={(rotation) =>
              updateObjectTransform(selectedObject.id, { rotation })
            }
            onReset={() =>
              updateObjectTransform(selectedObject.id, { rotation: [0, 0, 0] })
            }
          />

          <Vec3Editor
            label="Scale"
            unit="×"
            values={selectedObject.transform.scale}
            step={0.1}
            min={0.05}
            onChange={(scale) =>
              updateObjectTransform(selectedObject.id, { scale })
            }
            onReset={() =>
              updateObjectTransform(selectedObject.id, { scale: [1, 1, 1] })
            }
          />
        </div>

        {/* Dimensions */}
        <DimensionsEditor object={selectedObject} />

        {/* Engineering Material & Physical Estimates */}
        <div className="inspector-section">
          <h3>Engineering Material</h3>

          <label className="inspector-label" htmlFor="obj-material-select">
            Material Preset
          </label>
          <select
            id="obj-material-select"
            className="engineering-input"
            value={selectedObject.material}
            onChange={(e) =>
              updateObjectMeta(selectedObject.id, {
                material: e.target.value,
                colorOverride: null,
              })
            }
          >
            {AVAILABLE_MATERIAL_NAMES.map((mat) => (
              <option key={mat} value={mat}>
                {mat}
              </option>
            ))}
          </select>

          <div className="material-preview">
            <span>Display Color</span>
            <input
              type="color"
              className="color-picker-input"
              value={
                selectedObject.colorOverride ??
                getMaterialColor(selectedObject.material)
              }
              onChange={(e) =>
                updateObjectMeta(selectedObject.id, {
                  colorOverride: e.target.value,
                })
              }
              title="Override display color"
            />
            {selectedObject.colorOverride && (
              <button
                type="button"
                className="cad-mini-btn"
                onClick={() =>
                  updateObjectMeta(selectedObject.id, { colorOverride: null })
                }
              >
                Reset
              </button>
            )}
            <strong>{selectedObject.material}</strong>
          </div>

          <div className="specification-row">
            <span>Density</span>
            <strong>{matSpec.densityKgM3} kg/m³</strong>
          </div>
          <div className="specification-row">
            <span>Yield Strength</span>
            <strong>{matSpec.yieldStrengthMPa} MPa</strong>
          </div>
          <div className="specification-row">
            <span>Est. Volume</span>
            <strong>{volumeCm3} cm³</strong>
          </div>
          <div className="specification-row">
            <span>Est. Mass</span>
            <strong>{massKg} kg</strong>
          </div>
        </div>

        {/* Physics & Assembly Controls */}
        <div className="inspector-section">
          <h3>Physics &amp; Alignment</h3>
          <div className="dim-grid">
            <label className="dim-field">
              <span>Mass Override (kg)</span>
              <input
                type="number"
                min={0.01}
                step={0.1}
                value={selectedObject.massKg ?? Number(massKg)}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v) && v > 0) updateObjectMeta(selectedObject.id, { massKg: v })
                }}
              />
            </label>
            <label className="dim-field">
              <span>Friction (μ)</span>
              <input
                type="number"
                min={0.01}
                max={2}
                step={0.05}
                value={selectedObject.friction ?? 0.6}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v) && v >= 0) updateObjectMeta(selectedObject.id, { friction: v })
                }}
              />
            </label>
            <label className="dim-field">
              <span>Restitution</span>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={selectedObject.restitution ?? 0.2}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v) && v >= 0 && v <= 1) updateObjectMeta(selectedObject.id, { restitution: v })
                }}
              />
            </label>
            <label className="dim-field">
              <span>Conveyor Vel (m/s)</span>
              <input
                type="number"
                min={-10}
                max={10}
                step={0.1}
                value={selectedObject.conveyorSpeedMps ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v)) updateObjectMeta(selectedObject.id, { conveyorSpeedMps: v })
                }}
              />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <button
              type="button"
              className="cad-mini-btn"
              onClick={() => useWorkspaceStore.getState().alignSelectedToGround()}
            >
              Align Ground
            </button>
            <button
              type="button"
              className="cad-mini-btn"
              onClick={() => useWorkspaceStore.getState().alignSelectedToCenter()}
            >
              Center X/Z
            </button>
            <button
              type="button"
              className="cad-mini-btn"
              onClick={() =>
                selectedObject.parentId
                  ? useWorkspaceStore.getState().ungroupSelected()
                  : useWorkspaceStore.getState().groupSelectedIntoParent()
              }
            >
              {selectedObject.parentId ? 'Ungroup' : 'Group'}
            </button>
          </div>
        </div>

        {/* Robotic Arm Sub-inspector */}
        {selectedObject.kind === 'robotic-arm' && (
          <RoboticArmInspector object={selectedObject} />
        )}
      </div>
    </aside>
  )
}

export default PropertiesInspector
