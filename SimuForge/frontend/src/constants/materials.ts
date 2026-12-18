import type { ObjectDimensions, PrimitiveKind, Vec3 } from '../types/workspace'

export interface EngineeringMaterial {
  name: string
  color: string
  metalness: number
  roughness: number
  /** Density in kg/m^3 for mass estimation. */
  densityKgM3: number
  yieldStrengthMPa: number
}

export const ENGINEERING_MATERIALS: EngineeringMaterial[] = [
  {
    name: 'Aluminium',
    color: '#aebdca',
    metalness: 0.65,
    roughness: 0.3,
    densityKgM3: 2700,
    yieldStrengthMPa: 276,
  },
  {
    name: 'Steel',
    color: '#718096',
    metalness: 0.72,
    roughness: 0.34,
    densityKgM3: 7850,
    yieldStrengthMPa: 250,
  },
  {
    name: 'Stainless Steel',
    color: '#cbd5e1',
    metalness: 0.8,
    roughness: 0.24,
    densityKgM3: 8000,
    yieldStrengthMPa: 505,
  },
  {
    name: 'Titanium',
    color: '#8997aa',
    metalness: 0.75,
    roughness: 0.28,
    densityKgM3: 4500,
    yieldStrengthMPa: 880,
  },
  {
    name: 'Plastic',
    color: '#398bff',
    metalness: 0.15,
    roughness: 0.65,
    densityKgM3: 1180,
    yieldStrengthMPa: 45,
  },
  {
    name: 'Carbon Fibre',
    color: '#30343b',
    metalness: 0.35,
    roughness: 0.42,
    densityKgM3: 1600,
    yieldStrengthMPa: 600,
  },
  {
    name: 'Copper',
    color: '#d97745',
    metalness: 0.82,
    roughness: 0.25,
    densityKgM3: 8960,
    yieldStrengthMPa: 70,
  },
]

export const AVAILABLE_MATERIAL_NAMES = ENGINEERING_MATERIALS.map((m) => m.name)

export function getMaterialSpec(materialName: string): EngineeringMaterial {
  return (
    ENGINEERING_MATERIALS.find((m) => m.name === materialName) ??
    ENGINEERING_MATERIALS[0]
  )
}

export function getMaterialColor(materialName: string): string {
  return getMaterialSpec(materialName).color
}

/** 1 scene unit = 100 mm = 0.1 m */
export const MM_TO_SCENE = 0.01
export const SCENE_TO_MM = 100

/**
 * Estimates solid volume in cm^3 and mass in kg from dimensions (mm) and scale.
 */
export function estimateMassAndVolume(
  kind: PrimitiveKind,
  dimensions: ObjectDimensions,
  scale: Vec3,
  materialName: string,
  linkLengths?: number[]
): { volumeCm3: number; massKg: number } {
  const sx = Math.abs(scale[0])
  const sy = Math.abs(scale[1])
  const sz = Math.abs(scale[2])
  const scaleFactor = sx * sy * sz

  // Convert mm to cm for convenient cm^3 calculation
  const w = dimensions.width / 10
  const h = dimensions.height / 10
  const d = dimensions.depth / 10
  const r = dimensions.radius / 10
  const tr = dimensions.tubeRadius / 10

  let volumeCm3 = 0

  switch (kind) {
    case 'box':
    case 'beam':
    case 'plane':
      volumeCm3 = w * h * d
      break
    case 'cylinder':
    case 'shaft':
    case 'gear':
    case 'capsule':
      volumeCm3 = Math.PI * r * r * h
      break
    case 'sphere':
      volumeCm3 = (4 / 3) * Math.PI * r * r * r
      break
    case 'cone':
      volumeCm3 = (1 / 3) * Math.PI * r * r * h
      break
    case 'torus':
      volumeCm3 = 2 * Math.PI * Math.PI * r * tr * tr
      break
    case 'robotic-arm': {
      const totalLenCm = (linkLengths ?? []).reduce((sum, len) => sum + len / 10, 0)
      const baseVol = Math.PI * 7 * 7 * 3
      const linkVol = Math.PI * 1.05 * 1.05 * totalLenCm
      volumeCm3 = baseVol + linkVol
      break
    }
    case 'vehicle':
      volumeCm3 = w * h * d * 0.65
      break
  }

  volumeCm3 *= scaleFactor
  const densityGPerCm3 = getMaterialSpec(materialName).densityKgM3 / 1000
  const massKg = (volumeCm3 * densityGPerCm3) / 1000

  return {
    volumeCm3: Number(volumeCm3.toFixed(1)),
    massKg: Number(massKg.toFixed(3)),
  }
}
