import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { CameraPreset, Vec3 } from '../types/workspace'

interface CameraControllerProps {
  enabled: boolean
  presetRequest: { preset: CameraPreset; seq: number } | null
  focusTarget?: Vec3 | null
}

const PRESET_VIEWS: Record<
  CameraPreset,
  { offset: Vec3; target?: Vec3 }
> = {
  iso: { offset: [5.5, 4.2, 7.0] },
  top: { offset: [0.001, 9.5, 0.001] },
  bottom: { offset: [0.001, -9.5, 0.001] },
  front: { offset: [0, 2.2, 8.5] },
  back: { offset: [0, 2.2, -8.5] },
  left: { offset: [-8.5, 2.2, 0] },
  right: { offset: [8.5, 2.2, 0] },
  frame: { offset: [3.2, 2.5, 4.0] },
  reset: { offset: [5.5, 4.2, 7.0], target: [0, 0.8, 0] },
}

function CameraController({
  enabled,
  presetRequest,
  focusTarget,
}: CameraControllerProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const { camera } = useThree()

  useEffect(() => {
    if (!presetRequest) return

    const view = PRESET_VIEWS[presetRequest.preset]
    const target: Vec3 =
      presetRequest.preset === 'reset'
        ? [0, 0.8, 0]
        : focusTarget ?? [0, 0.8, 0]

    camera.position.set(
      target[0] + view.offset[0],
      target[1] + view.offset[1],
      target[2] + view.offset[2]
    )

    if (controlsRef.current) {
      controlsRef.current.target.set(target[0], target[1], target[2])
      controlsRef.current.update()
    } else {
      camera.lookAt(target[0], target[1], target[2])
    }
  }, [presetRequest, camera, focusTarget])

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={enabled}
      enableDamping
      dampingFactor={0.08}
      minDistance={1.5}
      maxDistance={45}
    />
  )
}

export default CameraController
