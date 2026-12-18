import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { Line, OrbitControls } from '@react-three/drei'
import { getMaterialSpec, MM_TO_SCENE } from './constants/materials'
import { createGearGeometry, createIBeamGeometry } from './scene/geometryBuilders'
import RoboticArmModel from './scene/RoboticArmModel'
import type { EnvironmentConfig } from './types/environment'
import type { SceneObject } from './types/workspace'
import type { CollisionRecord, SimulationFrameRecord } from './types/simulation'

const noop = () => {}

function ObjectView({
  object,
  position,
  rotation,
  jointAngles,
  inCollision,
  sensorDistanceM,
}: {
  object: SceneObject
  position: [number, number, number]
  rotation: [number, number, number]
  jointAngles?: number[] | null
  inCollision: boolean
  sensorDistanceM?: number | null
}) {
  const w = Math.max(0.05, object.dimensions.width * MM_TO_SCENE)
  const h = Math.max(0.05, object.dimensions.height * MM_TO_SCENE)
  const d = Math.max(0.05, object.dimensions.depth * MM_TO_SCENE)
  const r = Math.max(0.05, object.dimensions.radius * MM_TO_SCENE)
  const tr = Math.max(0.02, object.dimensions.tubeRadius * MM_TO_SCENE)
  const scale = object.transform.scale

  const gearGeometry = useMemo(() => {
    if (object.kind !== 'gear') return null
    return createGearGeometry(r, h, object.dimensions.teeth)
  }, [object.kind, r, h, object.dimensions.teeth])

  const beamGeometry = useMemo(() => {
    if (object.kind !== 'beam') return null
    return createIBeamGeometry(w, h, d)
  }, [object.kind, w, h, d])

  useEffect(() => () => { gearGeometry?.dispose() }, [gearGeometry])
  useEffect(() => () => { beamGeometry?.dispose() }, [beamGeometry])

  const matSpec = getMaterialSpec(object.material)
  const color = object.colorOverride || matSpec.color
  const rot = rotation.map((v) => THREE.MathUtils.degToRad(v)) as [number, number, number]
  const emissive = inCollision ? '#ef4444' : object.emissive && object.emissive !== '#000000' ? object.emissive : '#000000'
  const emissiveIntensity = inCollision ? 0.5 : 0

  return (
    <group position={position} rotation={rot} scale={scale}>
      {object.kind === 'robotic-arm' && object.roboticArm ? (
        <RoboticArmModel
          armData={{
            ...object.roboticArm,
            jointAngles: jointAngles && jointAngles.length ? jointAngles : object.roboticArm.jointAngles,
          }}
          baseMaterial={object.material}
          renderMode="solid"
          isObjectSelected={inCollision}
          selectedComponentId={null}
          onComponentHover={noop}
          onComponentSelect={noop}
        />
      ) : object.kind === 'vehicle' ? (
        <group>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.5, d]} />
            <meshStandardMaterial color={color} roughness={matSpec.roughness} metalness={matSpec.metalness} emissive={emissive} emissiveIntensity={emissiveIntensity} />
          </mesh>
          <mesh position={[-w * 0.08, h * 0.42, 0]} castShadow>
            <boxGeometry args={[w * 0.48, h * 0.36, d * 0.78]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.25} metalness={0.4} />
          </mesh>
          {[
            [w * 0.33, -h * 0.3, d * 0.56],
            [w * 0.33, -h * 0.3, -d * 0.56],
            [-w * 0.33, -h * 0.3, d * 0.56],
            [-w * 0.33, -h * 0.3, -d * 0.56],
          ].map((p, idx) => (
            <mesh key={idx} position={p as [number, number, number]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[Math.max(0.22, h * 0.38), Math.max(0.22, h * 0.38), Math.max(0.14, d * 0.16), 20]} />
              <meshStandardMaterial color="#1e293b" roughness={0.85} />
            </mesh>
          ))}
        </group>
      ) : object.kind === 'shaft' ? (
        <group>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[r, r, h, 32]} />
            <meshStandardMaterial color={color} roughness={matSpec.roughness} metalness={matSpec.metalness} emissive={emissive} emissiveIntensity={emissiveIntensity} />
          </mesh>
          {[-h * 0.36, h * 0.36].map((yPos, idx) => (
            <mesh key={idx} position={[0, yPos, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[r * 1.35, r * 1.35, Math.max(0.08, h * 0.08), 32]} />
              <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.25} />
            </mesh>
          ))}
        </group>
      ) : object.kind === 'gear' && gearGeometry ? (
        <mesh geometry={gearGeometry} castShadow receiveShadow>
          <meshStandardMaterial color={color} roughness={matSpec.roughness} metalness={matSpec.metalness} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
      ) : object.kind === 'beam' && beamGeometry ? (
        <mesh geometry={beamGeometry} castShadow receiveShadow>
          <meshStandardMaterial color={color} roughness={matSpec.roughness} metalness={matSpec.metalness} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
      ) : (
        <mesh castShadow receiveShadow>
          {object.kind === 'sphere' ? (
            <sphereGeometry args={[r, 28, 20]} />
          ) : object.kind === 'cylinder' ? (
            <cylinderGeometry args={[r, r, h, 28]} />
          ) : object.kind === 'cone' ? (
            <coneGeometry args={[r, h, 28]} />
          ) : object.kind === 'torus' ? (
            <torusGeometry args={[r, tr, 18, 40]} />
          ) : object.kind === 'capsule' ? (
            <capsuleGeometry args={[r, Math.max(0.05, h - r * 2), 12, 24]} />
          ) : object.kind === 'plane' ? (
            <boxGeometry args={[w, Math.max(0.02, h * 0.25), d]} />
          ) : (
            <boxGeometry args={[w, h, d]} />
          )}
          <meshStandardMaterial
            color={color}
            roughness={object.roughness ?? matSpec.roughness}
            metalness={object.metalness ?? matSpec.metalness}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
      )}
      {sensorDistanceM != null && (
        <Line
          points={[[0, 0.2, 0], [sensorDistanceM / 0.1, 0.2, 0]]}
          color="#22c55e"
          lineWidth={2}
        />
      )}
    </group>
  )
}

export default function SimulationPlayback3D({
  objects,
  environment,
  frame,
  frames = [],
  frameIndex = 0,
  contacts = [],
  engineLabel,
}: {
  objects: SceneObject[]
  environment: EnvironmentConfig
  frame: SimulationFrameRecord
  frames?: SimulationFrameRecord[]
  frameIndex?: number
  contacts?: CollisionRecord[]
  engineLabel: string
}) {
  const positions = new Map(frame.bodies.map((body) => [body.id, body]))
  const activeContacts = contacts.filter((c) => Math.abs(c.time - frame.time) < 0.05)
  const collidingIds = new Set<string>()
  for (const c of activeContacts) {
    if (c.bodyA !== 'ground') collidingIds.add(c.bodyA)
    if (c.bodyB !== 'ground') collidingIds.add(c.bodyB)
  }

  const trails = useMemo(() => {
    if (!frames.length) return []
    const slice = frames.slice(0, Math.max(1, frameIndex + 1))
    return objects
      .filter((o) => o.visible)
      .map((obj) => {
        const pts: [number, number, number][] = []
        for (const f of slice) {
          const b = f.bodies.find((item) => item.id === obj.id)
          if (b) pts.push(b.position)
        }
        return { id: obj.id, pts }
      })
      .filter((t) => t.pts.length >= 2)
  }, [frames, frameIndex, objects])

  return (
    <div className="sf-playback-viewport">
      <Canvas shadows camera={{ position: [6, 5, 7], fov: 45 }}>
        <color attach="background" args={['#09111f']} />
        <ambientLight intensity={0.55 * environment.lightingIntensity} />
        <hemisphereLight args={['#dbeafe', '#263247', 0.55]} />
        <directionalLight position={[6, 9, 4]} intensity={1.4 * environment.lightingIntensity} castShadow />
        {environment.hasGroundPlane && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
            <planeGeometry args={[environment.environmentSize, environment.environmentSize]} />
            <meshStandardMaterial color={environment.groundColor} />
          </mesh>
        )}
        {environment.obstacles.map((obstacle) => (
          <mesh
            key={obstacle.id}
            position={obstacle.position}
            rotation={obstacle.rotation.map((v) => THREE.MathUtils.degToRad(v)) as [number, number, number]}
            castShadow
          >
            {obstacle.shape === 'sphere' ? (
              <sphereGeometry args={[Math.max(...obstacle.size) / 2, 20, 12]} />
            ) : obstacle.shape === 'cylinder' ? (
              <cylinderGeometry args={[obstacle.size[0] / 2, obstacle.size[0] / 2, obstacle.size[1], 20]} />
            ) : (
              <boxGeometry args={obstacle.size} />
            )}
            <meshStandardMaterial color={obstacle.color} />
          </mesh>
        ))}
        {objects
          .filter((o) => o.visible)
          .map((object) => {
            const body = positions.get(object.id)
            const p = (body?.position ?? object.transform.position) as [number, number, number]
            const r = (body?.rotation ?? object.transform.rotation) as [number, number, number]
            return (
              <ObjectView
                key={object.id}
                object={object}
                position={p}
                rotation={r}
                jointAngles={body?.jointAngles}
                inCollision={collidingIds.has(object.id)}
                sensorDistanceM={body?.sensorDistanceM}
              />
            )
          })}
        {trails.map((trail) => (
          <Line key={trail.id} points={trail.pts} color="#38bdf8" lineWidth={1.5} transparent opacity={0.7} />
        ))}
        {activeContacts.map((contact, index) => (
          <mesh
            key={`${contact.time}-${index}`}
            position={[contact.point[0] / 0.1, contact.point[1] / 0.1, contact.point[2] / 0.1]}
          >
            <sphereGeometry args={[0.08, 12, 8]} />
            <meshBasicMaterial color="#ef4444" />
          </mesh>
        ))}
        <gridHelper args={[environment.environmentSize, 20, '#475569', '#273449']} />
        <OrbitControls makeDefault />
      </Canvas>
      <div className="sf-playback-overlay">
        Recorded Physics Frame · {engineLabel} · {objects.filter((o) => o.visible).length} scene objects
      </div>
    </div>
  )
}
