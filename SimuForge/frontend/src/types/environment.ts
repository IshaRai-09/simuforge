export type EnvironmentPresetId =
  | 'indoor-lab'
  | 'warehouse'
  | 'factory'
  | 'robotics-arena'
  | 'outdoor-terrain'
  | 'road'
  | 'obstacle-course'
  | 'custom'

export type ObstacleShape = 'box' | 'cylinder' | 'sphere' | 'ramp' | 'wall' | 'platform'

export interface EnvironmentObstacle {
  id: string
  name: string
  shape: ObstacleShape
  position: [number, number, number]
  rotation: [number, number, number]
  size: [number, number, number]
  color: string
  friction?: number
}

export interface EnvironmentConfig {
  presetId: EnvironmentPresetId
  name: string
  gravity: [number, number, number]
  hasGroundPlane: boolean
  groundColor: string
  groundFriction?: number
  environmentSize: number
  lightingIntensity: number
  ambientColor: string
  obstacles: EnvironmentObstacle[]
}
