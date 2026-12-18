import type { ThreeEvent } from '@react-three/fiber'
import { getMaterialSpec } from '../constants/materials'
import type {
  RenderMode,
  RoboticArmData,
  SelectedArmComponent,
} from '../types/workspace'

export type ArmHoverHandler = (
  component: SelectedArmComponent | null,
  event: ThreeEvent<PointerEvent>
) => void

export type ArmSelectHandler = (component: SelectedArmComponent) => void

interface RoboticArmModelProps {
  armData: RoboticArmData
  baseMaterial: string
  renderMode: RenderMode
  isObjectSelected: boolean
  selectedComponentId: string | null
  onComponentHover: ArmHoverHandler
  onComponentSelect: ArmSelectHandler
}

function ArmLink({
  index,
  totalJoints,
  linkLengths,
  jointAngles,
  linkMaterials,
  renderMode,
  selectedComponentId,
  onComponentHover,
  onComponentSelect,
}: {
  index: number
  totalJoints: number
  linkLengths: number[]
  jointAngles: number[]
  linkMaterials: string[]
  renderMode: RenderMode
  selectedComponentId: string | null
  onComponentHover: ArmHoverHandler
  onComponentSelect: ArmSelectHandler
}) {
  const linkLength = Math.max(0.1, linkLengths[index] / 100)
  const materialName = linkMaterials[index] ?? 'Aluminium'
  const materialSpec = getMaterialSpec(materialName)
  const angleInRadians = ((jointAngles[index] ?? 0) * Math.PI) / 180

  const jointNames = ['Shoulder Joint', 'Elbow Joint', 'Wrist Joint']
  const jointId = `joint-${index + 1}`
  const linkId = `link-${index + 1}`

  const jointInfo: SelectedArmComponent = {
    id: jointId,
    name: `Joint ${index + 1} - ${jointNames[index] || 'Joint'}`,
    type: 'Revolute Joint',
    details: `Rotation: ${jointAngles[index]}° | Range: -180° to +180°`,
  }

  const linkInfo: SelectedArmComponent = {
    id: linkId,
    name: `Link ${index + 1}`,
    type: 'Connecting Link',
    details: `Length: ${linkLengths[index]} mm | Material: ${materialName}`,
  }

  const jointSelected = selectedComponentId === jointId
  const linkSelected = selectedComponentId === linkId
  const isWireframe = renderMode === 'wireframe'
  const showOverlay = renderMode === 'overlay'

  return (
    <group>
      {/* Joint sphere */}
      <mesh
        castShadow
        receiveShadow
        onPointerOver={(event) => {
          event.stopPropagation()
          onComponentHover(jointInfo, event)
        }}
        onPointerMove={(event) => onComponentHover(jointInfo, event)}
        onPointerOut={(event) => {
          event.stopPropagation()
          onComponentHover(null, event)
        }}
        onClick={(event) => {
          event.stopPropagation()
          onComponentSelect(jointInfo)
        }}
      >
        <sphereGeometry args={[0.16, 24, 24]} />
        <meshStandardMaterial
          color={jointSelected ? '#60a5fa' : '#398bff'}
          emissive={jointSelected ? '#2563eb' : '#000000'}
          emissiveIntensity={jointSelected ? 1.1 : 0.15}
          metalness={0.6}
          roughness={0.3}
          wireframe={isWireframe}
        />
      </mesh>

      {showOverlay && (
        <mesh scale={1.005}>
          <sphereGeometry args={[0.16, 16, 16]} />
          <meshBasicMaterial
            color="#93c5fd"
            wireframe
            transparent
            opacity={0.35}
          />
        </mesh>
      )}

      {/* Rotate link around joint */}
      <group rotation={[0, 0, angleInRadians]}>
        <mesh
          position={[0, linkLength / 2, 0]}
          castShadow
          receiveShadow
          onPointerOver={(event) => {
            event.stopPropagation()
            onComponentHover(linkInfo, event)
          }}
          onPointerMove={(event) => onComponentHover(linkInfo, event)}
          onPointerOut={(event) => {
            event.stopPropagation()
            onComponentHover(null, event)
          }}
          onClick={(event) => {
            event.stopPropagation()
            onComponentSelect(linkInfo)
          }}
        >
          <cylinderGeometry args={[0.09, 0.12, linkLength, 24]} />
          <meshStandardMaterial
            color={linkSelected ? '#60a5fa' : materialSpec.color}
            emissive={linkSelected ? '#2563eb' : '#000000'}
            emissiveIntensity={linkSelected ? 0.75 : 0}
            metalness={materialSpec.metalness}
            roughness={materialSpec.roughness}
            wireframe={isWireframe}
          />
        </mesh>

        {showOverlay && (
          <mesh position={[0, linkLength / 2, 0]} scale={1.01}>
            <cylinderGeometry args={[0.09, 0.12, linkLength, 16]} />
            <meshBasicMaterial
              color="#93c5fd"
              wireframe
              transparent
              opacity={0.3}
            />
          </mesh>
        )}

        {index + 1 < totalJoints ? (
          <group position={[0, linkLength, 0]}>
            <ArmLink
              index={index + 1}
              totalJoints={totalJoints}
              linkLengths={linkLengths}
              jointAngles={jointAngles}
              linkMaterials={linkMaterials}
              renderMode={renderMode}
              selectedComponentId={selectedComponentId}
              onComponentHover={onComponentHover}
              onComponentSelect={onComponentSelect}
            />
          </group>
        ) : (
          <group position={[0, linkLength, 0]}>
            {/* End effector hub */}
            <mesh
              castShadow
              onPointerOver={(event) => {
                event.stopPropagation()
                onComponentHover(
                  {
                    id: 'end-effector',
                    name: 'End Effector - Gripper',
                    type: 'Two-Finger Gripper',
                    details: 'Two-finger gripper | 2 fingers',
                  },
                  event
                )
              }}
              onPointerMove={(event) => {
                onComponentHover(
                  {
                    id: 'end-effector',
                    name: 'End Effector - Gripper',
                    type: 'Two-Finger Gripper',
                    details: 'Two-finger gripper | 2 fingers',
                  },
                  event
                )
              }}
              onPointerOut={(event) => {
                event.stopPropagation()
                onComponentHover(null, event)
              }}
              onClick={(event) => {
                event.stopPropagation()
                onComponentSelect({
                  id: 'end-effector',
                  name: 'End Effector - Gripper',
                  type: 'Two-Finger Gripper',
                  details: 'Two-finger gripper | 2 fingers',
                })
              }}
            >
              <sphereGeometry args={[0.13, 24, 24]} />
              <meshStandardMaterial
                color={
                  selectedComponentId === 'end-effector' ? '#60a5fa' : '#398bff'
                }
                wireframe={isWireframe}
              />
            </mesh>

            {/* Gripper fingers */}
            {[-0.13, 0.13].map((x, i) => (
              <mesh key={i} position={[x, 0.2, 0]} castShadow>
                <boxGeometry args={[0.07, 0.35, 0.09]} />
                <meshStandardMaterial
                  color="#cbd5e1"
                  metalness={0.6}
                  roughness={0.35}
                  wireframe={isWireframe}
                />
              </mesh>
            ))}
          </group>
        )}
      </group>
    </group>
  )
}

function RoboticArmModel({
  armData,
  baseMaterial,
  renderMode,
  isObjectSelected,
  selectedComponentId,
  onComponentHover,
  onComponentSelect,
}: RoboticArmModelProps) {
  const totalJoints = armData.jointAngles.length
  const isWireframe = renderMode === 'wireframe'
  const showOverlay = renderMode === 'overlay'

  const baseInfo: SelectedArmComponent = {
    id: 'base',
    name: 'Base Plate',
    type: 'Fixed Foundation',
    details: `Material: ${baseMaterial}`,
  }

  const platformInfo: SelectedArmComponent = {
    id: 'platform',
    name: 'Rotating Platform',
    type: 'Rotating Base',
    details: 'Connects the robotic arm to its fixed base.',
  }

  return (
    <group>
      {/* Fixed base */}
      <mesh
        position={[0, 0.15, 0]}
        castShadow
        receiveShadow
        onPointerOver={(event) => {
          event.stopPropagation()
          onComponentHover(baseInfo, event)
        }}
        onPointerMove={(event) => onComponentHover(baseInfo, event)}
        onPointerOut={(event) => {
          event.stopPropagation()
          onComponentHover(null, event)
        }}
        onClick={(event) => {
          event.stopPropagation()
          onComponentSelect(baseInfo)
        }}
      >
        <cylinderGeometry args={[0.65, 0.75, 0.3, 48]} />
        <meshStandardMaterial
          color={
            selectedComponentId === 'base'
              ? '#60a5fa'
              : isObjectSelected
              ? '#314f7c'
              : '#263b5b'
          }
          emissive={selectedComponentId === 'base' ? '#2563eb' : '#000000'}
          emissiveIntensity={selectedComponentId === 'base' ? 0.8 : 0}
          metalness={0.7}
          roughness={0.35}
          wireframe={isWireframe}
        />
      </mesh>

      {showOverlay && (
        <mesh position={[0, 0.15, 0]} scale={1.005}>
          <cylinderGeometry args={[0.65, 0.75, 0.3, 24]} />
          <meshBasicMaterial
            color="#93c5fd"
            wireframe
            transparent
            opacity={0.3}
          />
        </mesh>
      )}

      {/* Rotating platform */}
      <mesh
        position={[0, 0.38, 0]}
        castShadow
        receiveShadow
        onPointerOver={(event) => {
          event.stopPropagation()
          onComponentHover(platformInfo, event)
        }}
        onPointerMove={(event) => onComponentHover(platformInfo, event)}
        onPointerOut={(event) => {
          event.stopPropagation()
          onComponentHover(null, event)
        }}
        onClick={(event) => {
          event.stopPropagation()
          onComponentSelect(platformInfo)
        }}
      >
        <cylinderGeometry args={[0.42, 0.42, 0.16, 40]} />
        <meshStandardMaterial
          color={selectedComponentId === 'platform' ? '#60a5fa' : '#398bff'}
          metalness={0.6}
          roughness={0.3}
          wireframe={isWireframe}
        />
      </mesh>

      {/* Arm chain */}
      <group position={[0, 0.46, 0]}>
        <ArmLink
          index={0}
          totalJoints={totalJoints}
          linkLengths={armData.linkLengths}
          jointAngles={armData.jointAngles}
          linkMaterials={armData.linkMaterials}
          renderMode={renderMode}
          selectedComponentId={selectedComponentId}
          onComponentHover={onComponentHover}
          onComponentSelect={onComponentSelect}
        />
      </group>
    </group>
  )
}

export default RoboticArmModel
