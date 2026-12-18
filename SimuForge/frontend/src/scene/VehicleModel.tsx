import { getMaterialSpec } from '../constants/materials'
import { getProceduralMaterialMaps } from './realisticMaterials'

export function VehicleModel({
  w,
  h,
  d,
  color,
  materialName,
  wireframe = false,
  emissive = '#000000',
  emissiveIntensity = 0,
}: {
  w: number
  h: number
  d: number
  color: string
  materialName: string
  wireframe?: boolean
  emissive?: string
  emissiveIntensity?: number
}) {
  const matSpec = getMaterialSpec(materialName)
  const maps = getProceduralMaterialMaps(materialName)
  const wheelR = Math.max(0.22, h * 0.38)
  const wheelW = Math.max(0.14, d * 0.16)
  const wheelPositions: [number, number, number][] = [
    [w * 0.33, -h * 0.3, d * 0.56],
    [w * 0.33, -h * 0.3, -d * 0.56],
    [-w * 0.33, -h * 0.3, d * 0.56],
    [-w * 0.33, -h * 0.3, -d * 0.56],
  ]

  return (
    <group>
      {/* Main lower chassis */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h * 0.44, d]} />
        <meshStandardMaterial
          color={color}
          map={maps?.map ?? null}
          bumpMap={maps?.bumpMap ?? null}
          bumpScale={0.012}
          roughnessMap={maps?.roughnessMap ?? null}
          metalness={matSpec.metalness}
          roughness={matSpec.roughness}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          wireframe={wireframe}
        />
      </mesh>

      {/* Underbody skid plate */}
      <mesh position={[0, -h * 0.24, 0]} castShadow receiveShadow>
        <boxGeometry args={[w * 0.88, h * 0.08, d * 0.84]} />
        <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.45} wireframe={wireframe} />
      </mesh>

      {/* Front & Rear Bumpers */}
      <mesh position={[w * 0.51, -h * 0.05, 0]} castShadow>
        <boxGeometry args={[w * 0.06, h * 0.22, d * 0.96]} />
        <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.6} wireframe={wireframe} />
      </mesh>
      <mesh position={[-w * 0.51, -h * 0.05, 0]} castShadow>
        <boxGeometry args={[w * 0.06, h * 0.22, d * 0.96]} />
        <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.6} wireframe={wireframe} />
      </mesh>

      {/* Headlights & Taillights */}
      {[-d * 0.32, d * 0.32].map((zOff, idx) => (
        <group key={idx}>
          <mesh position={[w * 0.545, 0.02, zOff]}>
            <boxGeometry args={[0.02, h * 0.1, d * 0.16]} />
            <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={1.2} />
          </mesh>
          <mesh position={[-w * 0.545, 0.02, zOff]}>
            <boxGeometry args={[0.02, h * 0.1, d * 0.16]} />
            <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.1} />
          </mesh>
        </group>
      ))}

      {/* Upper Cockpit / Sensor Canopy */}
      <mesh position={[-w * 0.06, h * 0.36, 0]} castShadow receiveShadow>
        <boxGeometry args={[w * 0.5, h * 0.32, d * 0.78]} />
        <meshPhysicalMaterial
          color="#0284c7"
          metalness={0.15}
          roughness={0.12}
          clearcoat={0.9}
          clearcoatRoughness={0.1}
          wireframe={wireframe}
        />
      </mesh>

      {/* Top LiDAR Turret */}
      <group position={[w * 0.08, h * 0.56, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[Math.min(w, d) * 0.11, Math.min(w, d) * 0.13, h * 0.14, 24]} />
          <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.25} wireframe={wireframe} />
        </mesh>
        <mesh position={[0, h * 0.06, 0]}>
          <cylinderGeometry args={[Math.min(w, d) * 0.095, Math.min(w, d) * 0.095, h * 0.05, 24]} />
          <meshStandardMaterial color="#0f172a" emissive="#38bdf8" emissiveIntensity={0.45} metalness={0.9} roughness={0.15} />
        </mesh>
      </group>

      {/* 4 Detailed Wheels (Rubber Tire + Alloy Rim + Axle Hub) */}
      {wheelPositions.map((pos, idx) => (
        <group key={idx} position={pos}>
          {/* Tire */}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[wheelR, wheelR, wheelW, 28]} />
            <meshStandardMaterial color="#111827" roughness={0.92} metalness={0.05} wireframe={wireframe} />
          </mesh>
          {/* Alloy Rim */}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[wheelR * 0.58, wheelR * 0.58, wheelW * 1.04, 20]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} wireframe={wireframe} />
          </mesh>
          {/* Center Axle Cap */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[wheelR * 0.22, wheelR * 0.22, wheelW * 1.12, 16]} />
            <meshStandardMaterial color="#38bdf8" metalness={0.7} roughness={0.3} wireframe={wireframe} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
