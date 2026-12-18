import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { Edges } from '@react-three/drei'
import { getMaterialSpec, MM_TO_SCENE } from '../constants/materials'
import type {
  RenderMode,
  SceneObject,
  SelectedArmComponent,
} from '../types/workspace'
import RoboticArmModel from './RoboticArmModel'
import { createGearGeometry, createIBeamGeometry } from './geometryBuilders'

interface SceneObjectMeshProps {
  object: SceneObject
  isSelected: boolean
  isDraggingGizmo: boolean
  renderMode: RenderMode
  selectedArmComponentId: string | null
  onRegisterGroup: (id: string, group: THREE.Group | null) => void
  onSelectObject: (id: string, armComponent?: SelectedArmComponent | null) => void
  onHoverInfo: (
    info: SelectedArmComponent | null,
    event: ThreeEvent<PointerEvent>
  ) => void
}

function SceneObjectMesh({
  object,
  isSelected,
  isDraggingGizmo,
  renderMode,
  selectedArmComponentId,
  onRegisterGroup,
  onSelectObject,
  onHoverInfo,
}: SceneObjectMeshProps) {
  const groupRef = useRef<THREE.Group | null>(null)

  useEffect(() => {
    onRegisterGroup(object.id, groupRef.current)
    return () => onRegisterGroup(object.id, null)
  }, [object.id, onRegisterGroup])

  // Sync store transforms to the Three.js Group whenever not actively dragging the gizmo
  useEffect(() => {
    const group = groupRef.current
    if (!group || isDraggingGizmo) return

    group.position.set(...object.transform.position)
    group.rotation.set(
      THREE.MathUtils.degToRad(object.transform.rotation[0]),
      THREE.MathUtils.degToRad(object.transform.rotation[1]),
      THREE.MathUtils.degToRad(object.transform.rotation[2])
    )
    group.scale.set(...object.transform.scale)
  }, [
    object.transform.position,
    object.transform.rotation,
    object.transform.scale,
    isDraggingGizmo,
  ])

  const w = Math.max(0.05, object.dimensions.width * MM_TO_SCENE)
  const h = Math.max(0.05, object.dimensions.height * MM_TO_SCENE)
  const d = Math.max(0.05, object.dimensions.depth * MM_TO_SCENE)
  const r = Math.max(0.05, object.dimensions.radius * MM_TO_SCENE)
  const tr = Math.max(0.02, object.dimensions.tubeRadius * MM_TO_SCENE)

  const gearGeometry = useMemo(() => {
    if (object.kind !== 'gear') return null
    return createGearGeometry(r, h, object.dimensions.teeth)
  }, [object.kind, r, h, object.dimensions.teeth])

  const beamGeometry = useMemo(() => {
    if (object.kind !== 'beam') return null
    return createIBeamGeometry(w, h, d)
  }, [object.kind, w, h, d])

  useEffect(() => {
    return () => {
      gearGeometry?.dispose()
    }
  }, [gearGeometry])

  useEffect(() => {
    return () => {
      beamGeometry?.dispose()
    }
  }, [beamGeometry])

  if (!object.visible) return null

  const matSpec = getMaterialSpec(object.material)
  const baseColor = object.colorOverride || matSpec.color
  const isWireframe = renderMode === 'wireframe'
  const showOverlay = renderMode === 'overlay'

  const hoverPayload: SelectedArmComponent = {
    id: object.id,
    name: object.name,
    type: object.kind.toUpperCase(),
    details: `Material: ${object.material}`,
  }

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    onHoverInfo(hoverPayload, event)
  }

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    onHoverInfo(hoverPayload, event)
  }

  const handlePointerOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    onHoverInfo(null, event)
  }

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    onSelectObject(object.id, null)
  }

  const renderPrimitiveGeometry = () => {
    switch (object.kind) {
      case 'box':
        return <boxGeometry args={[w, h, d]} />
      case 'cylinder':
        return <cylinderGeometry args={[r, r, h, 36]} />
      case 'sphere':
        return <sphereGeometry args={[r, 32, 24]} />
      case 'cone':
        return <coneGeometry args={[r, h, 32]} />
      case 'torus':
        return <torusGeometry args={[r, tr, 20, 48]} />
      case 'capsule':
        return <capsuleGeometry args={[r, Math.max(0.05, h - r * 2), 12, 24]} />
      case 'plane':
        return <boxGeometry args={[w, Math.max(0.02, h * 0.25), d]} />
      case 'shaft':
        return <cylinderGeometry args={[r, r, h, 32]} />
      default:
        return null
    }
  }

  return (
    <group ref={groupRef} name={object.name}>
      {object.kind === 'robotic-arm' && object.roboticArm ? (
        <RoboticArmModel
          armData={object.roboticArm}
          baseMaterial={object.material}
          renderMode={renderMode}
          isObjectSelected={isSelected}
          selectedComponentId={
            isSelected ? selectedArmComponentId : null
          }
          onComponentHover={onHoverInfo}
          onComponentSelect={(armComp) => onSelectObject(object.id, armComp)}
        />
      ) : object.kind === 'gear' && gearGeometry ? (
        <mesh
          geometry={gearGeometry}
          castShadow
          receiveShadow
          onPointerOver={handlePointerOver}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
        >
          <meshStandardMaterial
            color={baseColor}
            emissive={isSelected ? '#2563eb' : '#000000'}
            emissiveIntensity={isSelected ? 0.35 : 0}
            metalness={matSpec.metalness}
            roughness={matSpec.roughness}
            wireframe={isWireframe}
          />
          {showOverlay && (
            <Edges threshold={18} color={isSelected ? '#93c5fd' : '#cbd5e1'} />
          )}
          {isSelected && !showOverlay && (
            <Edges threshold={20} color="#60a5fa" />
          )}
        </mesh>
      ) : object.kind === 'beam' && beamGeometry ? (
        <mesh
          geometry={beamGeometry}
          castShadow
          receiveShadow
          onPointerOver={handlePointerOver}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
        >
          <meshStandardMaterial
            color={baseColor}
            emissive={isSelected ? '#2563eb' : '#000000'}
            emissiveIntensity={isSelected ? 0.35 : 0}
            metalness={matSpec.metalness}
            roughness={matSpec.roughness}
            wireframe={isWireframe}
          />
          {showOverlay && (
            <Edges threshold={18} color={isSelected ? '#93c5fd' : '#cbd5e1'} />
          )}
          {isSelected && !showOverlay && (
            <Edges threshold={20} color="#60a5fa" />
          )}
        </mesh>
      ) : object.kind === 'shaft' ? (
        <group
          onPointerOver={handlePointerOver}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
        >
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[r, r, h, 32]} />
            <meshStandardMaterial
              color={baseColor}
              emissive={isSelected ? '#2563eb' : '#000000'}
              emissiveIntensity={isSelected ? 0.35 : 0}
              metalness={matSpec.metalness}
              roughness={matSpec.roughness}
              wireframe={isWireframe}
            />
            {(showOverlay || isSelected) && (
              <Edges threshold={20} color={isSelected ? '#60a5fa' : '#cbd5e1'} />
            )}
          </mesh>
          {/* End bearing collars */}
          {[-h * 0.36, h * 0.36].map((yPos, idx) => (
            <mesh key={idx} position={[0, yPos, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[r * 1.35, r * 1.35, Math.max(0.08, h * 0.08), 32]} />
              <meshStandardMaterial
                color="#475569"
                metalness={0.8}
                roughness={0.25}
                wireframe={isWireframe}
              />
            </mesh>
          ))}
        </group>
      ) : object.kind === 'vehicle' ? (
        <group
          onPointerOver={handlePointerOver}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
        >
          {/* Chassis */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.5, d]} />
            <meshStandardMaterial
              color={baseColor}
              emissive={isSelected ? '#2563eb' : '#000000'}
              emissiveIntensity={isSelected ? 0.32 : 0}
              metalness={matSpec.metalness}
              roughness={matSpec.roughness}
              wireframe={isWireframe}
            />
            {(showOverlay || isSelected) && <Edges threshold={18} color="#60a5fa" />}
          </mesh>
          {/* Upper cabin */}
          <mesh position={[-w * 0.08, h * 0.42, 0]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.48, h * 0.36, d * 0.78]} />
            <meshStandardMaterial color="#38bdf8" metalness={0.4} roughness={0.25} wireframe={isWireframe} />
          </mesh>
          {/* 4 Wheels */}
          {[
            [w * 0.33, -h * 0.3, d * 0.56],
            [w * 0.33, -h * 0.3, -d * 0.56],
            [-w * 0.33, -h * 0.3, d * 0.56],
            [-w * 0.33, -h * 0.3, -d * 0.56],
          ].map((pos, idx) => (
            <mesh key={idx} position={pos as [number, number, number]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[Math.max(0.22, h * 0.38), Math.max(0.22, h * 0.38), Math.max(0.14, d * 0.16), 24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.85} metalness={0.15} wireframe={isWireframe} />
            </mesh>
          ))}
        </group>
      ) : (
        <>
          <mesh
            castShadow
            receiveShadow
            onPointerOver={handlePointerOver}
            onPointerMove={handlePointerMove}
            onPointerOut={handlePointerOut}
            onClick={handleClick}
          >
            {renderPrimitiveGeometry()}
            <meshStandardMaterial
              color={baseColor}
              emissive={isSelected ? '#2563eb' : '#000000'}
              emissiveIntensity={isSelected ? 0.32 : 0}
              metalness={matSpec.metalness}
              roughness={matSpec.roughness}
              wireframe={isWireframe}
            />
            {isSelected && !showOverlay && (
              <Edges threshold={18} color="#60a5fa" />
            )}
          </mesh>

          {showOverlay && (
            <mesh scale={1.004}>
              {renderPrimitiveGeometry()}
              <meshBasicMaterial
                color={isSelected ? '#93c5fd' : '#e2e8f0'}
                wireframe
                transparent
                opacity={0.35}
              />
            </mesh>
          )}
        </>
      )}
    </group>
  )
}

export default SceneObjectMesh
