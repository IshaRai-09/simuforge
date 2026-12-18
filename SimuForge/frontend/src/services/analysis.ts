import type { AnalysisIssue } from '../types/analysis'
import type { EnvironmentConfig } from '../types/environment'
import type { SceneObject } from '../types/workspace'
import { aabbOverlap, objectAabb, obstacleAabb, penetrationDepth } from '../utils/aabb'
import { createId, nowIso } from '../utils/id'
import { computeEndEffector, computeReachRadius } from '../utils/kinematics'

export function analyzeScene(
  objects: SceneObject[],
  environment: EnvironmentConfig,
  options?: { target?: [number, number, number] | null }
): AnalysisIssue[] {
  const issues: AnalysisIssue[] = []
  const visible = objects.filter((obj) => obj.visible)
  const boxes = visible.map(objectAabb)

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (!aabbOverlap(boxes[i], boxes[j])) continue
      const depth = penetrationDepth(boxes[i], boxes[j])
      issues.push({
        id: createId('issue'),
        type: 'object-collision',
        severity: depth > 0.12 ? 'critical' : 'high',
        objectIds: [boxes[i].id, boxes[j].id],
        title: 'Prototype parts intersect',
        explanation: `${boxes[i].name} overlaps ${boxes[j].name} by approximately ${(depth * 1000).toFixed(0)} mm in bounding-volume space.`,
        correction: 'Move, scale, or hide one of the overlapping objects so their volumes no longer occupy the same space.',
        timestamp: nowIso(),
      })
    }
  }

  for (const obj of visible) {
    const box = objectAabb(obj)
    if (environment.hasGroundPlane && box.min[1] < -0.02) {
      issues.push({
        id: createId('issue'),
        type: 'ground-intersection',
        severity: box.min[1] < -0.15 ? 'high' : 'medium',
        objectIds: [obj.id],
        title: 'Object intersects the ground plane',
        explanation: `${obj.name} extends ${(Math.abs(box.min[1]) * 1000).toFixed(0)} mm below Y = 0.`,
        correction: 'Raise the object so its lowest bound sits on or above the ground plane.',
        timestamp: nowIso(),
      })
    }

    const half = environment.environmentSize / 2
    if (
      box.min[0] < -half ||
      box.max[0] > half ||
      box.min[2] < -half ||
      box.max[2] > half
    ) {
      issues.push({
        id: createId('issue'),
        type: 'invalid-placement',
        severity: 'medium',
        objectIds: [obj.id],
        title: 'Object is outside the test environment',
        explanation: `${obj.name} extends beyond the ${environment.environmentSize} m environment bounds.`,
        correction: 'Move the prototype back into the configured test area or enlarge the environment.',
        timestamp: nowIso(),
      })
    }
  }

  for (const obj of visible) {
    const box = objectAabb(obj)
    for (const obstacle of environment.obstacles) {
      const obs = obstacleAabb(obstacle)
      if (!aabbOverlap(box, obs)) continue
      issues.push({
        id: createId('issue'),
        type: 'obstacle-collision',
        severity: 'high',
        objectIds: [obj.id, obstacle.id],
        title: 'Prototype collides with an environment obstacle',
        explanation: `${obj.name} intersects ${obstacle.name}. This would be a clearance failure in a physical test cell.`,
        correction: 'Reposition the prototype, shorten a robotic link, or move the obstacle.',
        timestamp: nowIso(),
      })
    }
  }

  for (const obj of visible) {
    if (!obj.roboticArm) continue
    obj.roboticArm.jointAngles.forEach((angle, index) => {
      const limit = obj.roboticArm?.jointLimits[index] ?? { min: -180, max: 180 }
      if (angle < limit.min || angle > limit.max) {
        issues.push({
          id: createId('issue'),
          type: 'joint-limit',
          severity: 'high',
          objectIds: [obj.id],
          title: `Joint ${index + 1} exceeds its limit`,
          explanation: `Joint ${index + 1} is at ${angle}°, outside ${limit.min}° to ${limit.max}°.`,
          correction: 'Reduce the joint command so it stays within the mechanical stop range.',
          timestamp: nowIso(),
        })
      }
    })

    const ee = computeEndEffector(obj.roboticArm, obj.transform.position)
    const reach = computeReachRadius(obj.roboticArm)
    if (options?.target) {
      const dist = Math.hypot(
        ee[0] - options.target[0],
        ee[1] - options.target[1],
        ee[2] - options.target[2]
      )
      const targetRange = Math.hypot(
        options.target[0] - obj.transform.position[0],
        options.target[1] - obj.transform.position[1] - 0.46,
        options.target[2] - obj.transform.position[2]
      )
      if (targetRange > reach + 0.05) {
        issues.push({
          id: createId('issue'),
          type: 'unreachable-target',
          severity: 'medium',
          objectIds: [obj.id],
          title: 'Target is outside the arm workspace',
          explanation: `Requested target is ${targetRange.toFixed(2)} m from the shoulder while total reach is ${reach.toFixed(2)} m.`,
          correction: 'Move the target closer, lengthen links, or relocate the robot base.',
          timestamp: nowIso(),
        })
      } else if (dist > 0.35) {
        issues.push({
          id: createId('issue'),
          type: 'unreachable-target',
          severity: 'low',
          objectIds: [obj.id],
          title: 'End effector is far from the requested target',
          explanation: `Gripper is ${dist.toFixed(2)} m from the target pose with the current joint set.`,
          correction: 'Adjust joint angles or run the planar IK helper for the first two joints.',
          timestamp: nowIso(),
        })
      }
    }
  }

  if (issues.length === 0) {
    issues.push({
      id: createId('issue'),
      type: 'failed-test',
      severity: 'info',
      objectIds: [],
      title: 'No geometric issues detected',
      explanation: 'Bounding-volume checks found no object overlap, ground intersection, or joint-limit violations in the current pose.',
      correction: 'Run a gravity or joint-sweep simulation to catch dynamic collisions that static analysis cannot see.',
      timestamp: nowIso(),
    })
  }

  return issues
}
