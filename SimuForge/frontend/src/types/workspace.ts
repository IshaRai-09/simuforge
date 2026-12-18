import type { EnvironmentConfig } from './environment'

export type PrimitiveKind =
  | 'box'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'torus'
  | 'plane'
  | 'capsule'
  | 'beam'
  | 'shaft'
  | 'gear'
  | 'robotic-arm'
  | 'vehicle'

export type ObjectRole = 'prototype' | 'obstacle' | 'environment'

export type TransformMode = 'select' | 'translate' | 'rotate' | 'scale'

export type RenderMode = 'solid' | 'wireframe' | 'overlay'

export type CameraPreset =
  | 'iso'
  | 'top'
  | 'bottom'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'frame'
  | 'reset'

export type Vec3 = [number, number, number]

export interface Transform3D {
  /** Scene units (1 scene unit = 100 mm). */
  position: Vec3
  /** Euler XYZ angles in degrees. */
  rotation: Vec3
  /** Uniform or per-axis scale multiplier. */
  scale: Vec3
}

/** Engineering dimensions stored in millimetres (mm). */
export interface ObjectDimensions {
  width: number
  height: number
  depth: number
  radius: number
  tubeRadius: number
  teeth: number
}

export interface JointLimit {
  min: number
  max: number
}

export interface RoboticArmData {
  jointAngles: number[]
  linkLengths: number[]
  linkMaterials: string[]
  jointLimits: JointLimit[]
}

export interface SceneObject {
  id: string
  name: string
  kind: PrimitiveKind
  role: ObjectRole
  parentId?: string | null
  visible: boolean
  locked: boolean
  material: string
  colorOverride: string | null
  roughness: number
  metalness: number
  opacity: number
  emissive: string
  massKg?: number
  friction?: number
  restitution?: number
  densityKgM3?: number
  conveyorSpeedMps?: number
  sensorRangeM?: number
  transform: Transform3D
  dimensions: ObjectDimensions
  roboticArm?: RoboticArmData
}

export interface WorkspaceViewportSettings {
  renderMode: RenderMode
  showGrid: boolean
  showAxes: boolean
  snapToGrid: boolean
  cameraProjection?: 'perspective' | 'orthographic'
}

export interface WorkspaceSceneSnapshot {
  objects: SceneObject[]
  viewport: WorkspaceViewportSettings
}

/**
 * Persisted workspace edits stored on each Project.
 * Keeps top-level robotic arm arrays for backward compatibility with earlier saves.
 */
export interface WorkspaceEdits {
  jointAngles: number[]
  linkLengths: number[]
  linkMaterials: string[]
  scene?: WorkspaceSceneSnapshot
  environment?: EnvironmentConfig
}

export interface SelectedArmComponent {
  id: string
  name: string
  type: string
  details: string
}
