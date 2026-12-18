import * as THREE from 'three'
import { getMaterialSpec, MM_TO_SCENE } from '../constants/materials'
import type { SceneObject } from '../types/workspace'

export function createGearGeometry(radius: number, height: number, teeth: number): THREE.ExtrudeGeometry {
  const safeTeeth = Math.max(6, Math.min(48, Math.round(teeth)))
  const outerR = radius
  const rootR = radius * 0.82
  const boreR = radius * 0.25

  const shape = new THREE.Shape()
  const step = (Math.PI * 2) / safeTeeth

  for (let i = 0; i < safeTeeth; i++) {
    const a0 = i * step
    const a1 = a0 + step * 0.18
    const a2 = a0 + step * 0.32
    const a3 = a0 + step * 0.52
    const a4 = a0 + step * 0.68

    if (i === 0) {
      shape.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR)
    } else {
      shape.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR)
    }
    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR)
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR)
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR)
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR)
  }
  shape.closePath()

  const hole = new THREE.Path()
  hole.absarc(0, 0, boreR, 0, Math.PI * 2, true)
  shape.holes.push(hole)

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: Math.min(0.02, height * 0.08),
    bevelSize: Math.min(0.015, radius * 0.03),
    bevelSegments: 2,
  })
  geo.center()
  geo.rotateX(Math.PI / 2)
  return geo
}

export function createIBeamGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const halfH = height / 2
  const halfD = depth / 2
  const flangeT = Math.max(height * 0.16, 0.04)
  const webT = Math.max(depth * 0.22, 0.04)
  const halfWeb = webT / 2

  const shape = new THREE.Shape()
  shape.moveTo(-halfD, -halfH)
  shape.lineTo(halfD, -halfH)
  shape.lineTo(halfD, -halfH + flangeT)
  shape.lineTo(halfWeb, -halfH + flangeT)
  shape.lineTo(halfWeb, halfH - flangeT)
  shape.lineTo(halfD, halfH - flangeT)
  shape.lineTo(halfD, halfH)
  shape.lineTo(-halfD, halfH)
  shape.lineTo(-halfD, halfH - flangeT)
  shape.lineTo(-halfWeb, halfH - flangeT)
  shape.lineTo(-halfWeb, -halfH + flangeT)
  shape.lineTo(-halfD, -halfH + flangeT)
  shape.closePath()

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
  })
  geo.center()
  geo.rotateY(Math.PI / 2)
  return geo
}

export function buildThreeObjectForSceneObject(obj: SceneObject): THREE.Group {
  const group = new THREE.Group()
  group.name = obj.name
  group.position.set(...obj.transform.position)
  group.rotation.set(
    THREE.MathUtils.degToRad(obj.transform.rotation[0]),
    THREE.MathUtils.degToRad(obj.transform.rotation[1]),
    THREE.MathUtils.degToRad(obj.transform.rotation[2]),
  )
  group.scale.set(...obj.transform.scale)

  const matSpec = getMaterialSpec(obj.material)
  const mat = new THREE.MeshStandardMaterial({
    color: obj.colorOverride || matSpec.color,
    metalness: obj.metalness ?? matSpec.metalness,
    roughness: obj.roughness ?? matSpec.roughness,
  })

  const w = Math.max(0.05, obj.dimensions.width * MM_TO_SCENE)
  const h = Math.max(0.05, obj.dimensions.height * MM_TO_SCENE)
  const d = Math.max(0.05, obj.dimensions.depth * MM_TO_SCENE)
  const r = Math.max(0.05, obj.dimensions.radius * MM_TO_SCENE)
  const tr = Math.max(0.02, obj.dimensions.tubeRadius * MM_TO_SCENE)

  if (obj.kind === 'robotic-arm' && obj.roboticArm) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.28, 24), mat)
    base.position.set(0, 0.14, 0)
    group.add(base)

    let parent: THREE.Object3D = group
    let offsetY = 0.28
    const lengths = obj.roboticArm.linkLengths
    const angles = obj.roboticArm.jointAngles
    for (let i = 0; i < lengths.length; i++) {
      const len = Math.max(0.1, (lengths[i] ?? 100) / 100)
      const angle = THREE.MathUtils.degToRad(angles[i] ?? 0)
      const pivot = new THREE.Group()
      pivot.position.set(0, offsetY, 0)
      pivot.rotation.set(0, 0, angle)
      const jointMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), mat)
      pivot.add(jointMesh)
      const linkMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, len, 18), mat)
      linkMesh.position.set(0, len / 2, 0)
      pivot.add(linkMesh)
      parent.add(pivot)
      parent = pivot
      offsetY = len
    }
    const gripper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.16), mat)
    gripper.position.set(0, offsetY + 0.07, 0)
    parent.add(gripper)
    return group
  }

  if (obj.kind === 'vehicle') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.5, d), mat)
    group.add(chassis)
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, h * 0.36, d * 0.78), mat)
    cabin.position.set(-w * 0.08, h * 0.42, 0)
    group.add(cabin)
    const wheelR = Math.max(0.22, h * 0.38)
    const wheelW = Math.max(0.14, d * 0.16)
    const wheelPositions: [number, number, number][] = [
      [w * 0.33, -h * 0.3, d * 0.56],
      [w * 0.33, -h * 0.3, -d * 0.56],
      [-w * 0.33, -h * 0.3, d * 0.56],
      [-w * 0.33, -h * 0.3, -d * 0.56],
    ]
    for (const wp of wheelPositions) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 20), mat)
      wheel.position.set(...wp)
      wheel.rotation.set(Math.PI / 2, 0, 0)
      group.add(wheel)
    }
    return group
  }

  let geo: THREE.BufferGeometry
  switch (obj.kind) {
    case 'sphere':
      geo = new THREE.SphereGeometry(r, 28, 20)
      break
    case 'cylinder':
    case 'shaft':
      geo = new THREE.CylinderGeometry(r, r, h, 28)
      break
    case 'cone':
      geo = new THREE.ConeGeometry(r, h, 28)
      break
    case 'torus':
      geo = new THREE.TorusGeometry(r, tr, 18, 40)
      break
    case 'capsule':
      geo = new THREE.CapsuleGeometry(r, Math.max(0.05, h - r * 2), 12, 24)
      break
    case 'plane':
      geo = new THREE.BoxGeometry(w, Math.max(0.02, h * 0.25), d)
      break
    case 'gear':
      geo = createGearGeometry(r, h, obj.dimensions.teeth)
      break
    case 'beam':
      geo = createIBeamGeometry(w, h, d)
      break
    default:
      geo = new THREE.BoxGeometry(w, h, d)
      break
  }
  group.add(new THREE.Mesh(geo, mat))
  return group
}
