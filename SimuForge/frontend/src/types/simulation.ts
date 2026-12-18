export type SimulationStatus = 'idle' | 'running' | 'paused' | 'completed' | 'failed'

export type SimulationKind =
  | 'gravity-drop'
  | 'collision-check'
  | 'rolling'
  | 'joint-sweep'
  | 'vehicle-navigation'
  | 'obstacle-avoidance'
  | 'conveyor'
  | 'trajectory'

export interface SimulationSettings {
  kind: SimulationKind
  durationS: number
  speed: number
  gravityOverride?: [number, number, number]
}

export interface BodyMetric {
  id: string
  name: string
  displacementM: number
  minYM: number
  maxSpeedMps: number
  collisionCount: number
  settled: boolean
  finalPosition: [number, number, number]
}

export interface SimulationFrameBody {
  id: string
  name: string
  position: [number, number, number]
  velocity: [number, number, number]
  rotation?: [number, number, number]
  isStatic: boolean
  half?: [number, number, number]
  jointAngles?: number[] | null
  speedMps?: number
  sensorDistanceM?: number | null
}

export interface SimulationFrameRecord {
  time: number
  bodies: SimulationFrameBody[]
  contacts: number
}

export interface CollisionRecord {
  time: number
  bodyA: string
  bodyB: string
  point: [number, number, number]
  penetrationM: number
  normalForceN: number
}

export interface PerformanceSample {
  time: number
  maxSpeedMps: number
  contacts: number
}

export interface SimulationResultSummary {
  id: string
  engine: string
  status: 'completed' | 'failed'
  kind: SimulationKind
  createdAt: string
  durationS: number
  collisionCount: number
  stabilityStatus: 'stable' | 'unstable' | 'collision-detected'
  stabilityScore?: number
  warnings: string[]
  notes: string[]
  bodyMetrics: BodyMetric[]
  issueCount: number
  passed: boolean
  frames?: SimulationFrameRecord[]
  collisions?: CollisionRecord[]
  series?: PerformanceSample[]
  logs?: string[]
  timeStepS?: number
  sampleFps?: number
  totalSteps?: number
}
