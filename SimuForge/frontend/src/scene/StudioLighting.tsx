import { ContactShadows, Environment, Lightformer } from '@react-three/drei'

export function StudioLighting({ intensity = 1.0 }: { intensity?: number }) {
  return (
    <>
      <ambientLight intensity={0.35 * intensity} />
      <hemisphereLight args={['#e0f2fe', '#0f172a', 0.45 * intensity]} />
      <directionalLight
        position={[7, 12, 6]}
        intensity={2.1 * intensity}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-camera-near={1}
        shadow-camera-far={35}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
      />
      <directionalLight position={[-7, 5, -5]} intensity={0.75 * intensity} color="#93c5fd" />
      <Environment resolution={256}>
        <group rotation={[-Math.PI / 3, 0, 1]}>
          <Lightformer form="rect" intensity={2.2} position={[0, 5, -5]} scale={[10, 4, 1]} color="#f8fafc" />
          <Lightformer form="rect" intensity={1.4} position={[-6, 2, 2]} scale={[8, 3, 1]} color="#bae6fd" />
          <Lightformer form="rect" intensity={1.1} position={[6, 2, 4]} scale={[6, 3, 1]} color="#fde68a" />
          <Lightformer form="ring" intensity={0.8} position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={6} color="#ffffff" />
        </group>
      </Environment>
      <ContactShadows
        position={[0, 0.003, 0]}
        opacity={0.45}
        scale={22}
        blur={1.8}
        far={6}
        resolution={512}
        color="#020617"
      />
    </>
  )
}
