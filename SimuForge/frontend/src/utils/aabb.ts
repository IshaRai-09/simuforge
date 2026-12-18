import { MM_TO_SCENE } from '../constants/materials'
import type { EnvironmentObstacle } from '../types/environment'
import type { SceneObject } from '../types/workspace'

export interface AABB {
  min: [number, number, number]
  max: [number, number, number]
  id: string
  name: string
}

function halfExtents(object: SceneObject): [number, number, number] {
  const sx = Math.abs(object.transform.scale[0])
  const sy = Math.abs(object.transform.scale[1])
  const sz = Math.abs(object.transform.scale[2])
  const { width, height, depth, radius, tubeRadius } = object.dimensions

  switch (object.kind) {
    case 'sphere':
      return [radius * MM_TO_SCENE * sx, radius * MM_TO_SCENE * sy, radius * MM_TO_SCENE * sz]
    case 'cylinder':
    case 'shaft':
    case 'cone':
    case 'capsule':
      return [radius * MM_TO_SCENE * sx, (height * MM_TO_SCENE * sy) / 2, radius * MM_TO_SCENE * sz]
    case 'torus':
      return [
        (radius + tubeRadius) * MM_TO_SCENE * sx,
        tubeRadius * MM_TO_SCENE * sy,
        (radius + tubeRadius) * MM_TO_SCENE * sz,
      ]
    case 'plane':
      return [(width * MM_TO_SCENE * sx) / 2, 0.01, (depth * MM_TO_SCENE * sz) / 2]
    case 'robotic-arm': {
      const reach =
        (object.roboticArm?.linkLengths.reduce((sum, len) => sum + len, 0) ?? 300) * MM_TO_SCENE
      return [0.75 * sx, Math.max(0.6, reach * 0.55) * sy, 0.75 * sz]
    }
    default:
      return [(width * MM_TO_SCENE * sx) / 2, (height * MM_TO_SCENE * sy) / 2, (depth * MM_TO_SCENE * sz) / 2]
  }
}

export function objectAabb(object: SceneObject): AABB {
  const [hx, hy, hz] = halfExtents(object)
  const [x, y, z] = object.transform.position
  return {
    id: object.id,
    name: object.name,
    min: [x - hx, y - hy, z - hz],
    max: [x + hx, y + hy, z + hz],
  }
}

export function obstacleAabb(obstacle: EnvironmentObstacle): AABB {
  const [sx, sy, sz] = obstacle.size
  const [x, y, z] = obstacle.position
  const hx = sx / 2
  const hy = sy / 2
  const hz = sz / 2
  return {
    id: obstacle.id,
    name: obstacle.name,
    min: [x - hx, y - hy, z - hz],
    max: [x + hx, y + hy, z + hz],
  }
}

export function aabbOverlap(a: AABB, b: AABB, epsilon = 0.002): boolean {
  return (
    a.min[0] <= b.max[0] - epsilon &&
    a.max[0] >= b.min[0] + epsilon &&
    a.min[1] <= b.max[1] - epsilon &&
    a.max[1] >= b.min[1] + epsilon &&
    a.min[2] <= b.max[2] - epsilon &&
    a.max[2] >= b.min[2] + epsilon
  )
}

export function penetrationDepth(a: AABB, b: AABB): number {
  const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0])
  const oy = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1])
  const oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2])
  return Math.max(0, Math.min(ox, oy, oz))
}
