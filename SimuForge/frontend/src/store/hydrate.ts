import { getMaterialSpec } from '../constants/materials'
import type { EnvironmentConfig } from '../types/environment'
import type { SceneObject } from '../types/workspace'
import { defaultEnvironment } from '../constants/environments'

export function hydrateObject(obj: SceneObject): SceneObject {
  const spec = getMaterialSpec(obj.material)
  const jointCount = obj.roboticArm?.jointAngles.length ?? 0
  return {
    ...obj,
    role: obj.role ?? 'prototype',
    roughness: obj.roughness ?? spec.roughness,
    metalness: obj.metalness ?? spec.metalness,
    opacity: obj.opacity ?? 1,
    emissive: obj.emissive ?? '#000000',
    transform: {
      position: [...obj.transform.position],
      rotation: [...obj.transform.rotation],
      scale: [...obj.transform.scale],
    },
    dimensions: { ...obj.dimensions },
    roboticArm: obj.roboticArm
      ? {
          jointAngles: [...obj.roboticArm.jointAngles],
          linkLengths: [...obj.roboticArm.linkLengths],
          linkMaterials: [...obj.roboticArm.linkMaterials],
          jointLimits:
            obj.roboticArm.jointLimits?.length === jointCount
              ? obj.roboticArm.jointLimits.map((limit) => ({ ...limit }))
              : Array.from({ length: jointCount }, () => ({ min: -180, max: 180 })),
        }
      : undefined,
  }
}

export function hydrateEnvironment(env?: EnvironmentConfig): EnvironmentConfig {
  if (!env) return defaultEnvironment()
  return {
    ...env,
    gravity: [...env.gravity],
    obstacles: env.obstacles.map((obs) => ({
      ...obs,
      position: [...obs.position],
      rotation: [...obs.rotation],
      size: [...obs.size],
    })),
  }
}
