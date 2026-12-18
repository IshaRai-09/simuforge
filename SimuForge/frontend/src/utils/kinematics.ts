import type { RoboticArmData, Vec3 } from '../types/workspace'

/** Forward kinematics matching the nested Z-rotation + Y-link arm model. */
export function computeEndEffector(
  arm: RoboticArmData,
  basePosition: Vec3 = [0, 0, 0]
): Vec3 {
  let x = basePosition[0]
  let y = basePosition[1] + 0.46
  const z = basePosition[2]
  let angle = 0

  for (let i = 0; i < arm.jointAngles.length; i++) {
    angle += ((arm.jointAngles[i] ?? 0) * Math.PI) / 180
    const length = Math.max(0.1, (arm.linkLengths[i] ?? 100) / 100)
    x += -Math.sin(angle) * length
    y += Math.cos(angle) * length
  }

  return [
    Number(x.toFixed(3)),
    Number(y.toFixed(3)),
    Number(z.toFixed(3)),
  ]
}

export function computeReachRadius(arm: RoboticArmData): number {
  return (arm.linkLengths.reduce((sum, len) => sum + Math.max(0, len), 0) / 100) + 0.46
}

/**
 * Planar 2-link analytic IK for the first two joints when a 2D target is given.
 * Remaining joints stay at 0. Returns null if the target is outside reachable radius.
 */
export function solvePlanarIk(
  arm: RoboticArmData,
  target: Vec3,
  basePosition: Vec3 = [0, 0, 0]
): number[] | null {
  const l1 = Math.max(0.1, (arm.linkLengths[0] ?? 100) / 100)
  const l2 = Math.max(0.1, (arm.linkLengths[1] ?? 100) / 100)
  const dx = target[0] - basePosition[0]
  const dy = target[1] - (basePosition[1] + 0.46)
  const dist = Math.hypot(dx, dy)
  const maxR = l1 + l2
  const minR = Math.abs(l1 - l2)

  if (dist > maxR + 0.02 || dist < minR - 0.02) return null

  const cosElbow = Math.min(1, Math.max(-1, (dx * dx + dy * dy - l1 * l1 - l2 * l2) / (2 * l1 * l2)))
  const elbow = Math.acos(cosElbow)
  const k1 = l1 + l2 * Math.cos(elbow)
  const k2 = l2 * Math.sin(elbow)
  const shoulder = Math.atan2(dx, dy) - Math.atan2(k2, k1)

  const angles = arm.jointAngles.map((_, index) => {
    if (index === 0) return Number(((shoulder * 180) / Math.PI).toFixed(1))
    if (index === 1) return Number(((elbow * 180) / Math.PI).toFixed(1))
    return 0
  })
  return angles
}
