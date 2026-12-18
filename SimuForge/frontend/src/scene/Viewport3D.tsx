import { useCallback, useState } from 'react'
import * as THREE from 'three'
import { Canvas, type ThreeEvent } from '@react-three/fiber'
import { OrthographicCamera, PerspectiveCamera, TransformControls } from '@react-three/drei'
import { useWorkspaceStore } from '../store/useWorkspaceStore'
import type { SelectedArmComponent } from '../types/workspace'
import CameraController from './CameraController'
import GridAndAxes from './GridAndAxes'
import SceneObjectMesh from './SceneObjectMesh'

function Viewport3D() {
  const objects = useWorkspaceStore((s) => s.objects)
  const selectedObjectId = useWorkspaceStore((s) => s.selectedObjectId)
  const selectedArmComponent = useWorkspaceStore((s) => s.selectedArmComponent)
  const transformMode = useWorkspaceStore((s) => s.transformMode)
  const viewport = useWorkspaceStore((s) => s.viewport)
  const environment = useWorkspaceStore((s) => s.environment)
  const cameraPresetRequest = useWorkspaceStore((s) => s.cameraPresetRequest)
  const isDraggingGizmo = useWorkspaceStore((s) => s.isDraggingGizmo)

  const selectObject = useWorkspaceStore((s) => s.selectObject)
  const setDraggingGizmo = useWorkspaceStore((s) => s.setDraggingGizmo)
  const updateObjectTransform = useWorkspaceStore((s) => s.updateObjectTransform)
  const captureHistory = useWorkspaceStore((s) => s.captureHistory)
  const [groupMap, setGroupMap] = useState<Record<string, THREE.Group>>({})

  const [hoveredInfo, setHoveredInfo] = useState<SelectedArmComponent | null>(null)
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 })

  const registerGroup = useCallback((id: string, group: THREE.Group | null) => {
    setGroupMap((prev) => {
      if (group === null) {
        if (!(id in prev)) return prev
        const next = { ...prev }
        delete next[id]
        return next
      }
      if (prev[id] === group) return prev
      return { ...prev, [id]: group }
    })
  }, [])

  const handleHoverInfo = useCallback(
    (info: SelectedArmComponent | null, event: ThreeEvent<PointerEvent>) => {
      setHoveredInfo(info)
      if (info) {
        setTooltipPos({
          x: event.nativeEvent.clientX,
          y: event.nativeEvent.clientY,
        })
      }
    },
    []
  )

  const selectedObject = objects.find((o) => o.id === selectedObjectId) ?? null
  const activeGroup =
    selectedObjectId && selectedObject?.visible && !selectedObject.locked
      ? groupMap[selectedObjectId] ?? null
      : null

  const showGizmo = Boolean(activeGroup) && transformMode !== 'select'

  const handleGizmoChange = useCallback(() => {
    if (!selectedObjectId || !activeGroup) return

    updateObjectTransform(selectedObjectId, {
      position: [
        Number(activeGroup.position.x.toFixed(3)),
        Number(activeGroup.position.y.toFixed(3)),
        Number(activeGroup.position.z.toFixed(3)),
      ],
      rotation: [
        Number(THREE.MathUtils.radToDeg(activeGroup.rotation.x).toFixed(1)),
        Number(THREE.MathUtils.radToDeg(activeGroup.rotation.y).toFixed(1)),
        Number(THREE.MathUtils.radToDeg(activeGroup.rotation.z).toFixed(1)),
      ],
      scale: [
        Number(activeGroup.scale.x.toFixed(3)),
        Number(activeGroup.scale.y.toFixed(3)),
        Number(activeGroup.scale.z.toFixed(3)),
      ],
    })
  }, [selectedObjectId, activeGroup, updateObjectTransform])

  return (
    <div className="cad-viewport-container">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [5.5, 4.2, 7.0], fov: 45, near: 0.1, far: 150 }}
        onPointerMissed={() => {
          if (!isDraggingGizmo) {
            selectObject(null, null)
          }
        }}
      >
        <color attach="background" args={['#09111f']} />
        {viewport.cameraProjection === 'orthographic' ? (
          <OrthographicCamera makeDefault position={[5.5, 4.2, 7.0]} zoom={65} near={-50} far={150} />
        ) : (
          <PerspectiveCamera makeDefault position={[5.5, 4.2, 7.0]} fov={45} near={0.1} far={150} />
        )}
        <ambientLight intensity={0.85} />
        <hemisphereLight args={['#dbeafe', '#1e293b', 0.45]} />
        <directionalLight
          position={[7, 11, 6]}
          intensity={1.9}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-near={1}
          shadow-camera-far={30}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
        />
        <directionalLight position={[-6, 4, -5]} intensity={0.55} color="#93c5fd" />

        <GridAndAxes
          showGrid={viewport.showGrid}
          showAxes={viewport.showAxes}
        />

        {environment.hasGroundPlane && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, 0]} receiveShadow>
            <planeGeometry args={[environment.environmentSize, environment.environmentSize]} />
            <meshStandardMaterial color={environment.groundColor} roughness={0.88} />
          </mesh>
        )}
        {environment.obstacles.map((obstacle) => (
          <mesh
            key={obstacle.id}
            position={obstacle.position}
            rotation={obstacle.rotation.map((deg) => THREE.MathUtils.degToRad(deg)) as [number, number, number]}
            castShadow
            receiveShadow
          >
            {obstacle.shape === 'cylinder' ? (
              <cylinderGeometry args={[obstacle.size[0] / 2, obstacle.size[0] / 2, obstacle.size[1], 24]} />
            ) : obstacle.shape === 'sphere' ? (
              <sphereGeometry args={[Math.max(...obstacle.size) / 2, 24, 16]} />
            ) : (
              <boxGeometry args={obstacle.size} />
            )}
            <meshStandardMaterial color={obstacle.color} roughness={0.8} />
          </mesh>
        ))}

        {objects.map((obj) => (
          <SceneObjectMesh
            key={obj.id}
            object={obj}
            isSelected={obj.id === selectedObjectId}
            isDraggingGizmo={isDraggingGizmo && obj.id === selectedObjectId}
            renderMode={viewport.renderMode}
            selectedArmComponentId={selectedArmComponent?.id ?? null}
            onRegisterGroup={registerGroup}
            onSelectObject={(id, armComp) => selectObject(id, armComp ?? null)}
            onHoverInfo={handleHoverInfo}
          />
        ))}

        {showGizmo && activeGroup && (
          <TransformControls
            object={activeGroup}
            mode={transformMode as 'translate' | 'rotate' | 'scale'}
            size={0.75}
            translationSnap={viewport.snapToGrid ? 0.5 : null}
            rotationSnap={viewport.snapToGrid ? Math.PI / 12 : null}
            scaleSnap={viewport.snapToGrid ? 0.1 : null}
            onMouseDown={() => {
              captureHistory()
              setDraggingGizmo(true)
            }}
            onMouseUp={() => {
              handleGizmoChange()
              setDraggingGizmo(false)
            }}
            onObjectChange={handleGizmoChange}
          />
        )}

        <CameraController
          enabled={!isDraggingGizmo}
          presetRequest={cameraPresetRequest}
          focusTarget={selectedObject?.transform.position ?? null}
        />
      </Canvas>

      {/* Viewport top-left HUD badge */}
      <div className="viewport-hud-top">
        <span className="hud-pill">
          Mode: <strong>{viewport.renderMode.toUpperCase()}</strong>
        </span>
        <span className="hud-pill">
          Tool: <strong>{transformMode.toUpperCase()}</strong>
        </span>
        <span className="hud-pill">
          Scale: <strong>1 unit = 100 mm</strong>
        </span>
      </div>

      {/* Viewport bottom controls hint */}
      <div className="viewport-hud-bottom">
        <span>LMB Drag: Orbit</span>
        <span>RMB Drag: Pan</span>
        <span>Scroll: Zoom</span>
        <span>Q/W/E/R: Select/Move/Rotate/Scale</span>
        <span>Del: Delete</span>
      </div>

      {/* Hover identification tooltip */}
      {hoveredInfo && !isDraggingGizmo && (
        <div
          className="component-tooltip"
          style={{
            left: Math.min(tooltipPos.x + 16, window.innerWidth - 290),
            top: Math.min(tooltipPos.y + 16, window.innerHeight - 130),
          }}
        >
          <div className="tooltip-label">COMPONENT IDENTIFICATION</div>
          <strong>{hoveredInfo.name}</strong>
          <p>{hoveredInfo.details}</p>
          <small>Click to select &amp; inspect</small>
        </div>
      )}
    </div>
  )
}

export default Viewport3D
