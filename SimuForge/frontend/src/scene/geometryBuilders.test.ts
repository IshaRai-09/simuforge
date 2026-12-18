import { describe, expect, it } from 'vitest'
import { buildThreeObjectForSceneObject } from './geometryBuilders'
import type { PrimitiveKind, SceneObject } from '../types/workspace'

const ALL_KINDS: PrimitiveKind[] = [
  'box',
  'cylinder',
  'sphere',
  'cone',
  'torus',
  'plane',
  'capsule',
  'beam',
  'shaft',
  'gear',
  'robotic-arm',
  'vehicle',
]

function makeObject(kind: PrimitiveKind): SceneObject {
  return {
    id: `test-${kind}`,
    name: `Test ${kind}`,
    kind,
    role: 'prototype',
    visible: true,
    locked: false,
    material: 'Aluminium',
    colorOverride: null,
    roughness: 0.4,
    metalness: 0.6,
    opacity: 1,
    emissive: '#000000',
    transform: { position: [0, 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    dimensions: { width: 120, height: 100, depth: 120, radius: 60, tubeRadius: 20, teeth: 16 },
    ...(kind === 'robotic-arm'
      ? {
          roboticArm: {
            jointAngles: [0, 20, -15],
            linkLengths: [100, 100, 90],
            linkMaterials: ['Aluminium', 'Aluminium', 'Titanium'],
            jointLimits: [
              { min: -180, max: 180 },
              { min: -180, max: 180 },
              { min: -180, max: 180 },
            ],
          },
        }
      : {}),
  }
}

describe('buildThreeObjectForSceneObject', () => {
  it('builds valid Three.js meshes for all 12 object kinds', () => {
    for (const kind of ALL_KINDS) {
      const group = buildThreeObjectForSceneObject(makeObject(kind))
      expect(group.children.length).toBeGreaterThan(0)
      expect(group.name).toBe(`Test ${kind}`)
    }
  })
})
