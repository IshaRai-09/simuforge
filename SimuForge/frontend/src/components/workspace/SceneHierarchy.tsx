import {
  Box,
  ChevronDown,
  ChevronRight,
  Circle,
  Cog,
  Cone,
  Copy,
  Cpu,
  Cylinder,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Torus,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceStore } from '../../store/useWorkspaceStore'
import type { PrimitiveKind, SceneObject } from '../../types/workspace'

function getKindIcon(kind: PrimitiveKind) {
  switch (kind) {
    case 'box':
      return Box
    case 'cylinder':
    case 'shaft':
      return Cylinder
    case 'sphere':
      return Circle
    case 'cone':
      return Cone
    case 'torus':
      return Torus
    case 'beam':
      return Wrench
    case 'gear':
      return Cog
    case 'robotic-arm':
      return Cpu
    default:
      return Box
  }
}

const QUICK_ADD_KINDS: { kind: PrimitiveKind; label: string }[] = [
  { kind: 'box', label: '+ Box' },
  { kind: 'cylinder', label: '+ Cylinder' },
  { kind: 'gear', label: '+ Gear' },
  { kind: 'beam', label: '+ Beam' },
]

function SceneHierarchy() {
  const objects = useWorkspaceStore((s) => s.objects)
  const selectedObjectId = useWorkspaceStore((s) => s.selectedObjectId)
  const selectedArmComponent = useWorkspaceStore((s) => s.selectedArmComponent)

  const selectObject = useWorkspaceStore((s) => s.selectObject)
  const updateObjectMeta = useWorkspaceStore((s) => s.updateObjectMeta)
  const duplicateObject = useWorkspaceStore((s) => s.duplicateObject)
  const deleteObject = useWorkspaceStore((s) => s.deleteObject)
  const addObject = useWorkspaceStore((s) => s.addObject)

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})

  function toggleExpand(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }))
  }

  function renderArmSubTree(obj: SceneObject) {
    if (!obj.roboticArm) return null
    const isExpanded = expandedIds[obj.id] ?? true
    if (!isExpanded) return null

    const jointNames = ['Shoulder Joint', 'Elbow Joint', 'Wrist Joint']

    return (
      <div className="hierarchy-sublist">
        <button
          type="button"
          className={`hierarchy-subitem ${
            selectedObjectId === obj.id && selectedArmComponent?.id === 'base'
              ? 'active'
              : ''
          }`}
          onClick={() =>
            selectObject(obj.id, {
              id: 'base',
              name: 'Base Plate',
              type: 'Fixed Foundation',
              details: `Material: ${obj.material}`,
            })
          }
        >
          <span>Base Plate</span>
        </button>

        <button
          type="button"
          className={`hierarchy-subitem ${
            selectedObjectId === obj.id &&
            selectedArmComponent?.id === 'platform'
              ? 'active'
              : ''
          }`}
          onClick={() =>
            selectObject(obj.id, {
              id: 'platform',
              name: 'Rotating Platform',
              type: 'Rotating Base',
              details: 'Connects the robotic arm to its fixed base.',
            })
          }
        >
          <span>Rotating Platform</span>
        </button>

        {obj.roboticArm.jointAngles.map((angle, index) => {
          const jointId = `joint-${index + 1}`
          const linkId = `link-${index + 1}`
          const length = obj.roboticArm?.linkLengths[index] ?? 100
          const mat = obj.roboticArm?.linkMaterials[index] ?? obj.material

          return (
            <div key={jointId}>
              <button
                type="button"
                className={`hierarchy-subitem ${
                  selectedObjectId === obj.id &&
                  selectedArmComponent?.id === jointId
                    ? 'active'
                    : ''
                }`}
                onClick={() =>
                  selectObject(obj.id, {
                    id: jointId,
                    name: `Joint ${index + 1} - ${jointNames[index] || 'Joint'}`,
                    type: 'Revolute Joint',
                    details: `Rotation: ${angle}° | Range: -180° to +180°`,
                  })
                }
              >
                <span>
                  Joint {index + 1} ({angle}°)
                </span>
              </button>

              <button
                type="button"
                className={`hierarchy-subitem ${
                  selectedObjectId === obj.id &&
                  selectedArmComponent?.id === linkId
                    ? 'active'
                    : ''
                }`}
                onClick={() =>
                  selectObject(obj.id, {
                    id: linkId,
                    name: `Link ${index + 1}`,
                    type: 'Connecting Link',
                    details: `Length: ${length} mm | Material: ${mat}`,
                  })
                }
              >
                <span>
                  Link {index + 1} ({length} mm)
                </span>
              </button>
            </div>
          )
        })}

        <button
          type="button"
          className={`hierarchy-subitem ${
            selectedObjectId === obj.id &&
            selectedArmComponent?.id === 'end-effector'
              ? 'active'
              : ''
          }`}
          onClick={() =>
            selectObject(obj.id, {
              id: 'end-effector',
              name: 'End Effector - Gripper',
              type: 'Two-Finger Gripper',
              details: 'Two-finger gripper | 2 fingers',
            })
          }
        >
          <span>End Effector - Gripper</span>
        </button>
      </div>
    )
  }

  return (
    <aside className="cad-sidebar-left">
      <div className="cad-panel-header">
        <div>
          <p className="eyebrow">SCENE GRAPH</p>
          <h2>Hierarchy ({objects.length})</h2>
        </div>
        <button
          type="button"
          className="cad-icon-btn"
          title="Add Box"
          onClick={() => addObject('box')}
        >
          <Plus size={15} />
        </button>
      </div>

      {/* Quick primitive creation strip */}
      <div className="hierarchy-quick-add">
        {QUICK_ADD_KINDS.map((item) => (
          <button
            key={item.kind}
            type="button"
            className="hierarchy-quick-btn"
            onClick={() => addObject(item.kind)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="hierarchy-list">
        {objects.length === 0 ? (
          <div className="hierarchy-empty">
            <p>Scene is empty.</p>
            <small>Use Add Object above to create 3D geometry.</small>
          </div>
        ) : (
          objects.map((obj) => {
            const Icon = getKindIcon(obj.kind)
            const isSelected = obj.id === selectedObjectId
            const hasChildren = obj.kind === 'robotic-arm' && Boolean(obj.roboticArm)
            const isExpanded = expandedIds[obj.id] ?? true

            return (
              <div key={obj.id} className="hierarchy-node">
                <div
                  className={`hierarchy-row ${isSelected ? 'selected' : ''} ${
                    !obj.visible ? 'hidden-obj' : ''
                  }`}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      className="hierarchy-expand-btn"
                      onClick={() => toggleExpand(obj.id)}
                      aria-label="Toggle sub-components"
                    >
                      {isExpanded ? (
                        <ChevronDown size={13} />
                      ) : (
                        <ChevronRight size={13} />
                      )}
                    </button>
                  ) : (
                    <span className="hierarchy-expand-spacer" />
                  )}

                  <button
                    type="button"
                    className="hierarchy-select-btn"
                    onClick={() => selectObject(obj.id, null)}
                  >
                    <Icon size={14} />
                    <span>{obj.name}</span>
                  </button>

                  <div className="hierarchy-actions">
                    <button
                      type="button"
                      className="cad-icon-btn"
                      title={obj.visible ? 'Hide object' : 'Show object'}
                      onClick={() =>
                        updateObjectMeta(obj.id, { visible: !obj.visible })
                      }
                    >
                      {obj.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </button>

                    <button
                      type="button"
                      className="cad-icon-btn"
                      title={obj.locked ? 'Unlock gizmo' : 'Lock gizmo'}
                      onClick={() =>
                        updateObjectMeta(obj.id, { locked: !obj.locked })
                      }
                    >
                      {obj.locked ? <Lock size={13} /> : <Unlock size={13} />}
                    </button>

                    <button
                      type="button"
                      className="cad-icon-btn"
                      title="Duplicate object"
                      onClick={() => duplicateObject(obj.id)}
                    >
                      <Copy size={13} />
                    </button>

                    <button
                      type="button"
                      className="cad-icon-btn danger"
                      title="Delete object"
                      onClick={() => deleteObject(obj.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {hasChildren && renderArmSubTree(obj)}
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}

export default SceneHierarchy
