import type { EnvironmentConfig } from '../types/environment'
import type { BodyMetric, SimulationKind, SimulationResultSummary } from '../types/simulation'
import type { SceneObject, Vec3 } from '../types/workspace'
import { aabbOverlap, objectAabb, obstacleAabb } from '../utils/aabb'
import { createId, nowIso } from '../utils/id'

const SCENE_TO_M = 0.1

export interface SimBodyState {
  id: string
  name: string
  position: Vec3
  velocity: Vec3
  isStatic: boolean
  half: [number, number, number]
}

export interface SimSnapshot {
  time: number
  bodies: SimBodyState[]
  contacts: number
}

function toHalf(object: SceneObject): [number, number, number] {
  const box = objectAabb(object)
  return [
    (box.max[0] - box.min[0]) / 2,
    (box.max[1] - box.min[1]) / 2,
    (box.max[2] - box.min[2]) / 2,
  ]
}

export function createSimBodies(objects: SceneObject[]): SimBodyState[] {
  return objects.filter((obj) => obj.visible).map((obj) => ({
    id: obj.id,
    name: obj.name,
    position: [...obj.transform.position] as Vec3,
    velocity: [0, 0, 0] as Vec3,
    isStatic: obj.locked || obj.kind === 'robotic-arm' || obj.role === 'environment',
    half: toHalf(obj),
  }))
}

function bodyBox(body: SimBodyState) {
  return {
    id: body.id,
    name: body.name,
    min: body.position.map((v, i) => v - body.half[i]) as Vec3,
    max: body.position.map((v, i) => v + body.half[i]) as Vec3,
  }
}

export function stepSimulation(
  bodies: SimBodyState[],
  environment: EnvironmentConfig,
  dt: number,
  gravityOverride?: Vec3,
): { bodies: SimBodyState[]; contacts: number } {
  const next = bodies.map((b) => ({ ...b, position: [...b.position] as Vec3, velocity: [...b.velocity] as Vec3 }))
  let contacts = 0
  const gravity = gravityOverride ?? environment.gravity

  for (const body of next) {
    if (body.isStatic) continue
    for (let axis = 0; axis < 3; axis++) body.velocity[axis] += gravity[axis] * dt
    for (let axis = 0; axis < 3; axis++) body.position[axis] += body.velocity[axis] * dt * SCENE_TO_M

    if (environment.hasGroundPlane) {
      const bottom = body.position[1] - body.half[1]
      if (bottom < 0) {
        body.position[1] = body.half[1]
        if (body.velocity[1] < 0) {
          body.velocity[1] *= -0.22
          contacts++
        }
        body.velocity[0] *= 0.86
        body.velocity[2] *= 0.86
        if (Math.abs(body.velocity[1]) < 0.15) body.velocity[1] = 0
      }
    }
  }

  for (let i = 0; i < next.length; i++) {
    for (let j = i + 1; j < next.length; j++) {
      if (aabbOverlap(bodyBox(next[i]), bodyBox(next[j]))) contacts++
    }
  }

  for (const body of next) {
    for (const obstacle of environment.obstacles) {
      if (aabbOverlap(bodyBox(body), obstacleAabb(obstacle))) {
        contacts++
        if (!body.isStatic) {
          body.velocity[0] *= -0.3
          body.velocity[2] *= -0.3
        }
      }
    }
  }
  return { bodies: next, contacts }
}

export function runSimulationFrames(
  objects: SceneObject[],
  environment: EnvironmentConfig,
  kind: SimulationKind,
  durationS: number,
): { initial: SimBodyState[]; frames: SimSnapshot[]; final: SimBodyState[]; totalContacts: number } {
  const initial = createSimBodies(objects)
  let bodies = initial.map((b) => ({ ...b, position: [...b.position] as Vec3, velocity: [...b.velocity] as Vec3 }))
  if (kind === 'gravity-drop') bodies = bodies.map((b) => b.isStatic ? b : { ...b, velocity: [0, 0, 0] as Vec3 })

  const frameCount = Math.max(30, Math.min(1200, Math.round(durationS * 60)))
  const dt = durationS / frameCount
  const frames: SimSnapshot[] = [{ time: 0, bodies: bodies.map(b => ({ ...b, position: [...b.position] as Vec3, velocity: [...b.velocity] as Vec3 })), contacts: 0 }]
  let totalContacts = 0
  const gravity = kind === 'collision-check' ? [0, 0, 0] as Vec3 : undefined

  for (let frame = 1; frame <= frameCount; frame++) {
    const step = stepSimulation(bodies, environment, dt, gravity)
    bodies = step.bodies
    totalContacts += step.contacts
    frames.push({ time: frame * dt, bodies: bodies.map(b => ({ ...b, position: [...b.position] as Vec3, velocity: [...b.velocity] as Vec3 })), contacts: step.contacts })
  }
  return { initial, frames, final: bodies, totalContacts }
}

export function summarizeSimulation(
  kind: SimulationKind,
  initial: SimBodyState[],
  final: SimBodyState[],
  durationS: number,
  collisionCount: number,
  engine = 'SimuForge local AABB engine',
): SimulationResultSummary {
  const bodyMetrics: BodyMetric[] = final.map((body) => {
    const start = initial.find((item) => item.id === body.id)
    const dx = body.position[0] - (start?.position[0] ?? body.position[0])
    const dy = body.position[1] - (start?.position[1] ?? body.position[1])
    const dz = body.position[2] - (start?.position[2] ?? body.position[2])
    const speed = Math.hypot(...body.velocity)
    return {
      id: body.id, name: body.name,
      displacementM: Number((Math.hypot(dx, dy, dz) * SCENE_TO_M).toFixed(4)),
      minYM: Number((body.position[1] * SCENE_TO_M).toFixed(4)),
      maxSpeedMps: Number((speed * SCENE_TO_M).toFixed(4)),
      collisionCount, settled: speed < 0.2, finalPosition: [...body.position] as Vec3,
    }
  })
  const unstable = bodyMetrics.some(m => !m.settled)
  const stabilityStatus = collisionCount > 0 ? 'collision-detected' : unstable ? 'unstable' : 'stable'
  const passed = collisionCount === 0 && !unstable
  return {
    id: createId('sim'), engine, status: 'completed', kind, createdAt: nowIso(),
    durationS, collisionCount, stabilityStatus,
    warnings: collisionCount > 0 ? [`${collisionCount} contact events were recorded during the run.`] : [],
    notes: [
      'Local simulation uses simplified explicit-Euler integration and axis-aligned bounding-box contacts.',
      'This is a software simulation, not hardware validation or a full multibody physics solver.',
    ],
    bodyMetrics, issueCount: collisionCount, passed,
  }
}

export function jointSweepAngles(start: number[], progress: number, amplitude = 40): number[] {
  return start.map((angle, index) => Number((angle + Math.sin(progress * Math.PI * 2 + index) * amplitude).toFixed(1)))
}
