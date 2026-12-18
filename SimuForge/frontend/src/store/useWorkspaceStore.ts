import { create } from 'zustand'
import type { PrototypeConfiguration } from '../pages/PrototypeConfig'
import { MM_TO_SCENE, getMaterialSpec } from '../constants/materials'
import { defaultEnvironment, environmentFromPreset } from '../constants/environments'
import type { MoodPreset } from '../constants/moods'
import { FINISH_PRESETS } from '../constants/moods'
import type { EnvironmentConfig, EnvironmentObstacle, EnvironmentPresetId } from '../types/environment'
import type {
  CameraPreset,
  ObjectDimensions,
  PrimitiveKind,
  RenderMode,
  RoboticArmData,
  SceneObject,
  SelectedArmComponent,
  Transform3D,
  TransformMode,
  WorkspaceEdits,
  WorkspaceViewportSettings,
} from '../types/workspace'
import { hydrateEnvironment, hydrateObject } from './hydrate'
import { createId as makeId } from '../utils/id'

const DEFAULT_CONFIG: PrototypeConfiguration = {
  modelType: 'Robotic Arm',
  material: 'Aluminium',
  length: 300,
  width: 100,
  height: 150,
  jointCount: 3,
  linkLength: 100,
  jointAngle: 45,
}

const DEFAULT_VIEWPORT: WorkspaceViewportSettings = {
  renderMode: 'solid',
  showGrid: true,
  showAxes: true,
  snapToGrid: false,
  cameraProjection: 'perspective',
}

function createId(prefix: string): string {
  return makeId(prefix)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function getKindLabel(kind: PrimitiveKind): string {
  const labels: Record<PrimitiveKind, string> = {
    box: 'Box',
    cylinder: 'Cylinder',
    sphere: 'Sphere',
    cone: 'Cone',
    torus: 'Torus',
    plane: 'Plane',
    capsule: 'Capsule',
    beam: 'Structural Beam',
    shaft: 'Drive Shaft',
    gear: 'Spur Gear',
    'robotic-arm': 'Robotic Arm',
    vehicle: '4-Wheel Vehicle',
  }
  return labels[kind]
}

function defaultDimensionsForKind(kind: PrimitiveKind): ObjectDimensions {
  switch (kind) {
    case 'box':
      return { width: 120, height: 120, depth: 120, radius: 60, tubeRadius: 20, teeth: 16 }
    case 'cylinder':
      return { width: 100, height: 140, depth: 100, radius: 55, tubeRadius: 20, teeth: 16 }
    case 'sphere':
      return { width: 120, height: 120, depth: 120, radius: 65, tubeRadius: 20, teeth: 16 }
    case 'cone':
      return { width: 120, height: 150, depth: 120, radius: 60, tubeRadius: 20, teeth: 16 }
    case 'torus':
      return { width: 140, height: 50, depth: 140, radius: 70, tubeRadius: 22, teeth: 16 }
    case 'plane':
      return { width: 400, height: 4, depth: 400, radius: 200, tubeRadius: 10, teeth: 16 }
    case 'capsule':
      return { width: 80, height: 160, depth: 80, radius: 40, tubeRadius: 20, teeth: 16 }
    case 'beam':
      return { width: 320, height: 60, depth: 80, radius: 40, tubeRadius: 15, teeth: 16 }
    case 'shaft':
      return { width: 60, height: 280, depth: 60, radius: 28, tubeRadius: 15, teeth: 16 }
    case 'gear':
      return { width: 160, height: 35, depth: 160, radius: 80, tubeRadius: 15, teeth: 16 }
    case 'robotic-arm':
      return { width: 150, height: 300, depth: 150, radius: 75, tubeRadius: 15, teeth: 12 }
    case 'vehicle':
      return { width: 320, height: 110, depth: 200, radius: 45, tubeRadius: 20, teeth: 16 }
  }
}

function restingYForKind(kind: PrimitiveKind, dimensions: ObjectDimensions): number {
  switch (kind) {
    case 'box':
    case 'beam':
    case 'cylinder':
    case 'cone':
    case 'shaft':
    case 'gear':
      return (dimensions.height * MM_TO_SCENE) / 2
    case 'sphere':
      return dimensions.radius * MM_TO_SCENE
    case 'torus':
      return (dimensions.radius + dimensions.tubeRadius) * MM_TO_SCENE
    case 'plane':
      return 0
    case 'capsule':
      return (dimensions.height * MM_TO_SCENE) / 2
    case 'robotic-arm':
      return 0
    case 'vehicle':
      return (dimensions.height * MM_TO_SCENE) * 0.65
  }
}

function normalizeArmArray<T>(
  source: T[] | undefined,
  count: number,
  fallback: T
): T[] {
  return Array.from({ length: count }, (_, i) =>
    source && i < source.length ? source[i] : fallback
  )
}

function appearanceFor(material: string) {
  const spec = getMaterialSpec(material)
  return {
    roughness: spec.roughness,
    metalness: spec.metalness,
    opacity: 1,
    emissive: '#000000' as const,
    role: 'prototype' as const,
  }
}

function buildInitialObjects(
  configuration?: PrototypeConfiguration,
  initialEdits?: WorkspaceEdits
): SceneObject[] {
  if (initialEdits?.scene?.objects && initialEdits.scene.objects.length > 0) {
    return initialEdits.scene.objects.map((obj) => hydrateObject(obj))
  }

  const config = configuration ?? DEFAULT_CONFIG
  const totalJoints = clamp(Math.floor(config.jointCount || 3), 1, 12)

  if (config.modelType === 'Robotic Arm' || config.modelType === 'Robot Gripper') {
    const armData: RoboticArmData = {
      jointAngles: normalizeArmArray(initialEdits?.jointAngles, totalJoints, config.jointAngle),
      linkLengths: normalizeArmArray(initialEdits?.linkLengths, totalJoints, config.linkLength),
      linkMaterials: normalizeArmArray(initialEdits?.linkMaterials, totalJoints, config.material),
      jointLimits: Array.from({ length: totalJoints }, () => ({ min: -180, max: 180 })),
    }

    return [
      {
        id: createId('arm'),
        name: config.modelType,
        kind: 'robotic-arm',
        visible: true,
        locked: false,
        material: config.material,
        colorOverride: null,
        ...appearanceFor(config.material),
        transform: {
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
        },
        dimensions: defaultDimensionsForKind('robotic-arm'),
        roboticArm: {
          ...armData,
          jointLimits: Array.from({ length: totalJoints }, () => ({ min: -180, max: 180 })),
        },
      },
    ]
  }

  const material = config.material || 'Aluminium'
  const w = clamp(config.length || 120, 10, 1000)
  const d = clamp(config.width || 80, 10, 1000)
  const h = clamp(config.height || 60, 10, 1000)

  if (config.modelType === 'Mechanical Gear') {
    const dims: ObjectDimensions = {
      ...defaultDimensionsForKind('gear'),
      radius: clamp(Math.max(w, d) / 2, 20, 400),
      height: clamp(h, 10, 300),
      width: w,
      depth: d,
    }
    return [
      {
        id: createId('gear'),
        name: 'Primary Spur Gear',
        kind: 'gear',
        visible: true,
        locked: false,
        material,
        colorOverride: null,
        ...appearanceFor(material),
        transform: {
          position: [0, restingYForKind('gear', dims), 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
        },
        dimensions: dims,
      },
    ]
  }

  if (config.modelType === 'Beam') {
    const dims: ObjectDimensions = {
      ...defaultDimensionsForKind('beam'),
      width: w,
      height: h,
      depth: d,
    }
    return [
      {
        id: createId('beam'),
        name: 'Structural Beam',
        kind: 'beam',
        visible: true,
        locked: false,
        material,
        colorOverride: null,
        ...appearanceFor(material),
        transform: {
          position: [0, restingYForKind('beam', dims), 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
        },
        dimensions: dims,
      },
    ]
  }

  if (config.modelType === 'Shaft') {
    const dims: ObjectDimensions = {
      ...defaultDimensionsForKind('shaft'),
      radius: clamp(Math.min(w, d) / 2, 10, 300),
      height: clamp(Math.max(h, w), 20, 1000),
    }
    return [
      {
        id: createId('shaft'),
        name: 'Drive Shaft',
        kind: 'shaft',
        visible: true,
        locked: false,
        material,
        colorOverride: null,
        ...appearanceFor(material),
        transform: {
          position: [0, restingYForKind('shaft', dims), 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
        },
        dimensions: dims,
      },
    ]
  }

  if (config.modelType === 'Mobile Robot') {
    const dims: ObjectDimensions = {
      ...defaultDimensionsForKind('vehicle'),
      width: clamp(w, 120, 1200),
      depth: clamp(d, 100, 800),
      height: clamp(h, 60, 500),
    }
    return [
      {
        id: createId('vehicle'),
        name: 'Mobile Robot',
        kind: 'vehicle',
        visible: true,
        locked: false,
        material,
        colorOverride: null,
        ...appearanceFor(material),
        transform: {
          position: [0, restingYForKind('vehicle', dims), 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
        },
        dimensions: dims,
      },
    ]
  }

  // Mechanical Assembly / fallback: create a starter multi-part assembly
  const baseDims: ObjectDimensions = {
    ...defaultDimensionsForKind('box'),
    width: Math.max(w, 180),
    height: 30,
    depth: Math.max(d, 140),
  }
  const gearDims = defaultDimensionsForKind('gear')
  const shaftDims: ObjectDimensions = {
    ...defaultDimensionsForKind('shaft'),
    height: 180,
    radius: 22,
  }

  return [
    {
      id: createId('box'),
      name: 'Mounting Base Plate',
      kind: 'box',
      visible: true,
      locked: false,
      material: 'Steel',
      colorOverride: null,
      ...appearanceFor('Steel'),
      transform: {
        position: [0, restingYForKind('box', baseDims), 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      dimensions: baseDims,
    },
    {
      id: createId('gear'),
      name: 'Drive Gear',
      kind: 'gear',
      visible: true,
      locked: false,
      material,
      colorOverride: null,
      ...appearanceFor(material),
      transform: {
        position: [0, 0.5, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      dimensions: gearDims,
    },
    {
      id: createId('shaft'),
      name: 'Main Axle Shaft',
      kind: 'shaft',
      visible: true,
      locked: false,
      material: 'Stainless Steel',
      colorOverride: null,
      ...appearanceFor('Stainless Steel'),
      transform: {
        position: [0, 1.2, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      dimensions: shaftDims,
    },
  ]
}

interface HistorySnapshot {
  objects: SceneObject[]
  environment: EnvironmentConfig
}

const MAX_HISTORY = 50
function pushSnapshot(state: {
  past: HistorySnapshot[]
  objects: SceneObject[]
  environment: EnvironmentConfig
}): HistorySnapshot[] {
  return [
    ...state.past.slice(-(MAX_HISTORY - 1)),
    { objects: state.objects, environment: state.environment },
  ]
}

interface WorkspaceStore {
  activeProjectId: string | null
  objects: SceneObject[]
  selectedObjectId: string | null
  selectedArmComponent: SelectedArmComponent | null
  transformMode: TransformMode
  viewport: WorkspaceViewportSettings
  cameraPresetRequest: { preset: CameraPreset; seq: number } | null
  isDraggingGizmo: boolean
  dirty: boolean
  activeConfiguration: PrototypeConfiguration
  environment: EnvironmentConfig
  highlightedObjectIds: string[]
  past: HistorySnapshot[]
  future: HistorySnapshot[]

  setActiveProjectId: (id: string | null) => void
  initializeWorkspace: (
    configuration?: PrototypeConfiguration,
    initialEdits?: WorkspaceEdits,
    environment?: EnvironmentConfig
  ) => void
  addObject: (kind: PrimitiveKind) => void
  selectObject: (
    id: string | null,
    armComponent?: SelectedArmComponent | null
  ) => void
  setTransformMode: (mode: TransformMode) => void
  setRenderMode: (mode: RenderMode) => void
  toggleGrid: () => void
  toggleAxes: () => void
  toggleSnapToGrid: () => void
  toggleCameraProjection: () => void
  requestCameraPreset: (preset: CameraPreset) => void
  setDraggingGizmo: (dragging: boolean) => void

  updateObjectTransform: (id: string, patch: Partial<Transform3D>) => void
  updateObjectDimensions: (id: string, patch: Partial<ObjectDimensions>) => void
  updateObjectMeta: (
    id: string,
    patch: Partial<
      Pick<
        SceneObject,
        | 'name'
        | 'material'
        | 'colorOverride'
        | 'visible'
        | 'locked'
        | 'roughness'
        | 'metalness'
        | 'opacity'
        | 'emissive'
        | 'parentId'
        | 'massKg'
        | 'friction'
        | 'restitution'
        | 'densityKgM3'
        | 'conveyorSpeedMps'
        | 'sensorRangeM'
      >
    >
  ) => void
  alignSelectedToGround: () => void
  alignSelectedToCenter: () => void
  groupSelectedIntoParent: () => void
  ungroupSelected: () => void
  duplicateObject: (id: string) => void
  deleteObject: (id: string) => void
  applyMood: (mood: MoodPreset, scope: 'selected' | 'scene') => void
  applyFinish: (finishId: string, scope: 'selected' | 'scene') => void
  setEnvironmentPreset: (presetId: EnvironmentPresetId) => void
  updateEnvironment: (patch: Partial<EnvironmentConfig>) => void
  addObstacle: (shape: EnvironmentObstacle['shape']) => void
  updateObstacle: (id: string, patch: Partial<EnvironmentObstacle>) => void
  removeObstacle: (id: string) => void
  setHighlightedObjectIds: (ids: string[]) => void
  captureHistory: () => void
  clearHistory: () => void
  resetHistory: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  undo: () => void
  redo: () => void
  applyJointAngles: (objectId: string, angles: number[]) => void
  applyBodyPositions: (positions: Record<string, [number, number, number]>) => void

  updateArmJointAngle: (objectId: string, jointIndex: number, angle: number) => void
  updateArmLinkLength: (objectId: string, linkIndex: number, length: number) => void
  updateArmLinkMaterial: (
    objectId: string,
    linkIndex: number,
    material: string
  ) => void
  resetArmJoint: (objectId: string, jointIndex: number) => void
  resetAllArmJoints: (objectId: string) => void
  resetAllArmLengths: (objectId: string) => void
  resetArmLinkMaterial: (objectId: string, linkIndex: number) => void
  resetAllArmMaterials: (objectId: string) => void

  buildWorkspaceEdits: () => WorkspaceEdits
  markSaved: () => void
  importObjects: (objects: SceneObject[]) => void
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  activeProjectId: null,
  objects: [],
  selectedObjectId: null,
  selectedArmComponent: null,
  transformMode: 'translate',
  viewport: { ...DEFAULT_VIEWPORT },
  cameraPresetRequest: null,
  isDraggingGizmo: false,
  dirty: false,
  activeConfiguration: DEFAULT_CONFIG,
  environment: defaultEnvironment(),
  highlightedObjectIds: [],
  past: [],
  future: [],

  setActiveProjectId: (activeProjectId) => set({ activeProjectId }),

  initializeWorkspace: (configuration, initialEdits, environment) => {
    const activeConfiguration = configuration ?? DEFAULT_CONFIG
    const objects = buildInitialObjects(activeConfiguration, initialEdits)
    const viewport = initialEdits?.scene?.viewport
      ? { ...initialEdits.scene.viewport }
      : { ...DEFAULT_VIEWPORT }

    set({
      activeConfiguration,
      objects,
      viewport,
      environment: hydrateEnvironment(environment ?? initialEdits?.environment),
      selectedObjectId: objects[0]?.id ?? null,
      selectedArmComponent: null,
      transformMode: 'translate',
      cameraPresetRequest: null,
      isDraggingGizmo: false,
      dirty: false,
      highlightedObjectIds: [],
      past: [],
      future: [],
    })
  },

  addObject: (kind) => {
    const state = get()
    const countOfKind =
      state.objects.filter((obj) => obj.kind === kind).length + 1
    const dimensions = defaultDimensionsForKind(kind)
    const offsetIndex = state.objects.length % 6
    const offsetX = offsetIndex === 0 ? 0 : ((offsetIndex % 2 === 0 ? -1 : 1) * Math.ceil(offsetIndex / 2) * 1.4)
    const offsetZ = offsetIndex > 2 ? 1.2 : 0

    const material = state.activeConfiguration.material || 'Aluminium'
    const newObject: SceneObject = {
      id: createId(kind),
      name: `${getKindLabel(kind)} ${countOfKind}`,
      kind,
      visible: true,
      locked: false,
      material,
      colorOverride: null,
      ...appearanceFor(material),
      transform: {
        position: [
          Number(offsetX.toFixed(2)),
          Number(restingYForKind(kind, dimensions).toFixed(2)),
          Number(offsetZ.toFixed(2)),
        ],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      dimensions,
      roboticArm:
        kind === 'robotic-arm'
          ? {
              jointAngles: [0, 35, -35],
              linkLengths: [100, 100, 90],
              linkMaterials: ['Aluminium', 'Aluminium', 'Titanium'],
              jointLimits: [
                { min: -180, max: 180 },
                { min: -180, max: 180 },
                { min: -180, max: 180 },
              ],
            }
          : undefined,
    }

    set({
      objects: [...state.objects, newObject],
      selectedObjectId: newObject.id,
      selectedArmComponent: null,
      dirty: true,
      past: pushSnapshot(state),
      future: [],
    })
  },

  selectObject: (id, armComponent = null) => {
    set({
      selectedObjectId: id,
      selectedArmComponent: armComponent,
    })
  },

  setTransformMode: (mode) => set({ transformMode: mode }),

  setRenderMode: (renderMode) =>
    set((state) => ({
      viewport: { ...state.viewport, renderMode },
      dirty: true,
    })),

  toggleGrid: () =>
    set((state) => ({
      viewport: { ...state.viewport, showGrid: !state.viewport.showGrid },
      dirty: true,
    })),

  toggleAxes: () =>
    set((state) => ({
      viewport: { ...state.viewport, showAxes: !state.viewport.showAxes },
      dirty: true,
    })),

  toggleSnapToGrid: () =>
    set((state) => ({
      viewport: { ...state.viewport, snapToGrid: !state.viewport.snapToGrid },
      dirty: true,
    })),

  toggleCameraProjection: () =>
    set((state) => ({
      viewport: {
        ...state.viewport,
        cameraProjection:
          state.viewport.cameraProjection === 'orthographic' ? 'perspective' : 'orthographic',
      },
      dirty: true,
    })),

  alignSelectedToGround: () => {
    const state = get()
    if (!state.selectedObjectId) return
    set({
      objects: state.objects.map((obj) => {
        if (obj.id !== state.selectedObjectId) return obj
        const y = restingYForKind(obj.kind, obj.dimensions)
        return { ...obj, transform: { ...obj.transform, position: [obj.transform.position[0], y, obj.transform.position[2]] } }
      }),
      past: pushSnapshot(state),
      future: [],
      dirty: true,
    })
  },

  alignSelectedToCenter: () => {
    const state = get()
    if (!state.selectedObjectId) return
    set({
      objects: state.objects.map((obj) =>
        obj.id === state.selectedObjectId
          ? { ...obj, transform: { ...obj.transform, position: [0, obj.transform.position[1], 0] } }
          : obj
      ),
      past: pushSnapshot(state),
      future: [],
      dirty: true,
    })
  },

  groupSelectedIntoParent: () => {
    const state = get()
    if (!state.selectedObjectId || state.objects.length < 2) return
    const parent = state.objects.find((o) => o.id !== state.selectedObjectId)
    if (!parent) return
    set({
      objects: state.objects.map((obj) =>
        obj.id === state.selectedObjectId ? { ...obj, parentId: parent.id } : obj
      ),
      past: pushSnapshot(state),
      future: [],
      dirty: true,
    })
  },

  ungroupSelected: () => {
    const state = get()
    if (!state.selectedObjectId) return
    set({
      objects: state.objects.map((obj) =>
        obj.id === state.selectedObjectId ? { ...obj, parentId: null } : obj
      ),
      past: pushSnapshot(state),
      future: [],
      dirty: true,
    })
  },

  requestCameraPreset: (preset) =>
    set((state) => ({
      cameraPresetRequest: {
        preset,
        seq: (state.cameraPresetRequest?.seq ?? 0) + 1,
      },
    })),

  setDraggingGizmo: (isDraggingGizmo) => set({ isDraggingGizmo }),

  updateObjectTransform: (id, patch) =>
    set((state) => ({
      objects: state.objects.map((obj) =>
        obj.id === id
          ? {
              ...obj,
              transform: {
                position: patch.position
                  ? [...patch.position]
                  : obj.transform.position,
                rotation: patch.rotation
                  ? [...patch.rotation]
                  : obj.transform.rotation,
                scale: patch.scale ? [...patch.scale] : obj.transform.scale,
              },
            }
          : obj
      ),
      dirty: true,
    })),

  updateObjectDimensions: (id, patch) =>
    set((state) => ({
      objects: state.objects.map((obj) =>
        obj.id === id
          ? { ...obj, dimensions: { ...obj.dimensions, ...patch } }
          : obj
      ),
      dirty: true,
    })),

  updateObjectMeta: (id, patch) =>
    set((state) => ({
      objects: state.objects.map((obj) =>
        obj.id === id ? { ...obj, ...patch } : obj
      ),
      dirty: true,
    })),

  duplicateObject: (id) => {
    const state = get()
    const target = state.objects.find((obj) => obj.id === id)
    if (!target) return

    const copy: SceneObject = {
      ...hydrateObject(target),
      id: createId(target.kind),
      name: `${target.name} Copy`,
      transform: {
        position: [
          Number((target.transform.position[0] + 1.2).toFixed(2)),
          target.transform.position[1],
          Number((target.transform.position[2] + 0.8).toFixed(2)),
        ],
        rotation: [...target.transform.rotation],
        scale: [...target.transform.scale],
      },
    }

    set({
      objects: [...state.objects, copy],
      selectedObjectId: copy.id,
      selectedArmComponent: null,
      dirty: true,
      past: pushSnapshot(state),
      future: [],
    })
  },

  deleteObject: (id) =>
    set((state) => {
      const remaining = state.objects.filter((obj) => obj.id !== id)
      const nextSelected =
        state.selectedObjectId === id
          ? remaining[0]?.id ?? null
          : state.selectedObjectId

      return {
        objects: remaining,
        selectedObjectId: nextSelected,
        selectedArmComponent:
          state.selectedObjectId === id ? null : state.selectedArmComponent,
        dirty: true,
        past: pushSnapshot(state),
        future: [],
      }
    }),

  updateArmJointAngle: (objectId, jointIndex, angle) => {
    const safeAngle = clamp(angle, -180, 180)
    set((state) => {
      const objects = state.objects.map((obj) => {
        if (obj.id !== objectId || !obj.roboticArm) return obj
        const jointAngles = obj.roboticArm.jointAngles.map((v, i) =>
          i === jointIndex ? safeAngle : v
        )
        return {
          ...obj,
          roboticArm: { ...obj.roboticArm, jointAngles },
        }
      })

      const selectedArmComponent =
        state.selectedArmComponent?.id === `joint-${jointIndex + 1}`
          ? {
              ...state.selectedArmComponent,
              details: `Rotation: ${safeAngle}° | Range: -180° to +180°`,
            }
          : state.selectedArmComponent

      return { objects, selectedArmComponent, dirty: true }
    })
  },

  updateArmLinkLength: (objectId, linkIndex, length) => {
    const safeLength = clamp(length, 10, 500)
    set((state) => {
      let currentMaterial = 'Aluminium'
      const objects = state.objects.map((obj) => {
        if (obj.id !== objectId || !obj.roboticArm) return obj
        currentMaterial = obj.roboticArm.linkMaterials[linkIndex] ?? 'Aluminium'
        const linkLengths = obj.roboticArm.linkLengths.map((v, i) =>
          i === linkIndex ? safeLength : v
        )
        return {
          ...obj,
          roboticArm: { ...obj.roboticArm, linkLengths },
        }
      })

      const selectedArmComponent =
        state.selectedArmComponent?.id === `link-${linkIndex + 1}`
          ? {
              ...state.selectedArmComponent,
              details: `Length: ${safeLength} mm | Material: ${currentMaterial}`,
            }
          : state.selectedArmComponent

      return { objects, selectedArmComponent, dirty: true }
    })
  },

  updateArmLinkMaterial: (objectId, linkIndex, material) => {
    set((state) => {
      let currentLength = 100
      const objects = state.objects.map((obj) => {
        if (obj.id !== objectId || !obj.roboticArm) return obj
        currentLength = obj.roboticArm.linkLengths[linkIndex] ?? 100
        const linkMaterials = obj.roboticArm.linkMaterials.map((v, i) =>
          i === linkIndex ? material : v
        )
        return {
          ...obj,
          roboticArm: { ...obj.roboticArm, linkMaterials },
        }
      })

      const selectedArmComponent =
        state.selectedArmComponent?.id === `link-${linkIndex + 1}`
          ? {
              ...state.selectedArmComponent,
              details: `Length: ${currentLength} mm | Material: ${material}`,
            }
          : state.selectedArmComponent

      return { objects, selectedArmComponent, dirty: true }
    })
  },

  resetArmJoint: (objectId, jointIndex) => {
    const defaultAngle = get().activeConfiguration.jointAngle
    get().updateArmJointAngle(objectId, jointIndex, defaultAngle)
  },

  resetAllArmJoints: (objectId) => {
    const { activeConfiguration } = get()
    set((state) => {
      const objects = state.objects.map((obj) => {
        if (obj.id !== objectId || !obj.roboticArm) return obj
        return {
          ...obj,
          roboticArm: {
            ...obj.roboticArm,
            jointAngles: obj.roboticArm.jointAngles.map(
              () => activeConfiguration.jointAngle
            ),
          },
        }
      })

      const selectedArmComponent =
        state.selectedArmComponent?.id.startsWith('joint-')
          ? {
              ...state.selectedArmComponent,
              details: `Rotation: ${activeConfiguration.jointAngle}° | Range: -180° to +180°`,
            }
          : state.selectedArmComponent

      return { objects, selectedArmComponent, dirty: true }
    })
  },

  resetAllArmLengths: (objectId) => {
    const { activeConfiguration } = get()
    set((state) => {
      let targetMaterial = activeConfiguration.material
      const objects = state.objects.map((obj) => {
        if (obj.id !== objectId || !obj.roboticArm) return obj
        if (state.selectedArmComponent?.id.startsWith('link-')) {
          const idx = Number(state.selectedArmComponent.id.replace('link-', '')) - 1
          targetMaterial = obj.roboticArm.linkMaterials[idx] ?? targetMaterial
        }
        return {
          ...obj,
          roboticArm: {
            ...obj.roboticArm,
            linkLengths: obj.roboticArm.linkLengths.map(
              () => activeConfiguration.linkLength
            ),
          },
        }
      })

      const selectedArmComponent =
        state.selectedArmComponent?.id.startsWith('link-')
          ? {
              ...state.selectedArmComponent,
              details: `Length: ${activeConfiguration.linkLength} mm | Material: ${targetMaterial}`,
            }
          : state.selectedArmComponent

      return { objects, selectedArmComponent, dirty: true }
    })
  },

  resetArmLinkMaterial: (objectId, linkIndex) => {
    const defaultMat = get().activeConfiguration.material
    get().updateArmLinkMaterial(objectId, linkIndex, defaultMat)
  },

  resetAllArmMaterials: (objectId) => {
    const { activeConfiguration } = get()
    set((state) => {
      let targetLength = activeConfiguration.linkLength
      const objects = state.objects.map((obj) => {
        if (obj.id !== objectId || !obj.roboticArm) return obj
        if (state.selectedArmComponent?.id.startsWith('link-')) {
          const idx = Number(state.selectedArmComponent.id.replace('link-', '')) - 1
          targetLength = obj.roboticArm.linkLengths[idx] ?? targetLength
        }
        return {
          ...obj,
          roboticArm: {
            ...obj.roboticArm,
            linkMaterials: obj.roboticArm.linkMaterials.map(
              () => activeConfiguration.material
            ),
          },
        }
      })

      const selectedArmComponent =
        state.selectedArmComponent?.id.startsWith('link-')
          ? {
              ...state.selectedArmComponent,
              details: `Length: ${targetLength} mm | Material: ${activeConfiguration.material}`,
            }
          : state.selectedArmComponent

      return { objects, selectedArmComponent, dirty: true }
    })
  },

  applyMood: (mood, scope) => {
    const state = get()
    const ids =
      scope === 'scene'
        ? state.objects.map((obj) => obj.id)
        : state.selectedObjectId
          ? [state.selectedObjectId]
          : []
    if (ids.length === 0) return
    set({
      objects: state.objects.map((obj, index) =>
        ids.includes(obj.id)
          ? {
              ...obj,
              colorOverride: mood.colors[index % mood.colors.length],
              roughness: mood.roughness,
              metalness: mood.metalness,
              emissive: mood.emissive,
            }
          : obj
      ),
      dirty: true,
      past: pushSnapshot(state),
      future: [],
    })
  },

  applyFinish: (finishId, scope) => {
    const finish = FINISH_PRESETS.find((item) => item.id === finishId)
    if (!finish) return
    const state = get()
    const ids =
      scope === 'scene'
        ? state.objects.map((obj) => obj.id)
        : state.selectedObjectId
          ? [state.selectedObjectId]
          : []
    set({
      objects: state.objects.map((obj) =>
        ids.includes(obj.id)
          ? {
              ...obj,
              roughness: finish.roughness,
              metalness: finish.metalness,
              opacity: finish.opacity,
            }
          : obj
      ),
      dirty: true,
      past: pushSnapshot(state),
      future: [],
    })
  },

  setEnvironmentPreset: (presetId) =>
    set((state) => ({
      environment: environmentFromPreset(presetId),
      dirty: true,
      past: pushSnapshot(state),
      future: [],
    })),

  updateEnvironment: (patch) =>
    set((state) => ({
      environment: { ...state.environment, ...patch },
      dirty: true,
    })),

  addObstacle: (shape) =>
    set((state) => {
      const obstacle: EnvironmentObstacle = {
        id: createId('obs'),
        name: `${shape[0].toUpperCase()}${shape.slice(1)} ${state.environment.obstacles.length + 1}`,
        shape,
        position: [1.4, 0.35, 0.8],
        rotation: shape === 'ramp' ? [0, 0, -18] : [0, 0, 0],
        size:
          shape === 'wall'
            ? [0.12, 1.2, 1.8]
            : shape === 'cylinder'
              ? [0.2, 0.8, 0.2]
              : [0.8, 0.4, 0.8],
        color: '#64748b',
      }
      return {
        environment: {
          ...state.environment,
          presetId: 'custom',
          name: 'Custom',
          obstacles: [...state.environment.obstacles, obstacle],
        },
        dirty: true,
      }
    }),

  updateObstacle: (id, patch) =>
    set((state) => ({
      environment: {
        ...state.environment,
        obstacles: state.environment.obstacles.map((obs) =>
          obs.id === id ? { ...obs, ...patch } : obs
        ),
      },
      dirty: true,
    })),

  removeObstacle: (id) =>
    set((state) => ({
      environment: {
        ...state.environment,
        obstacles: state.environment.obstacles.filter((obs) => obs.id !== id),
      },
      dirty: true,
    })),

  setHighlightedObjectIds: (highlightedObjectIds) => set({ highlightedObjectIds }),
  captureHistory: () => {
    const state = get()

    set({
      past: pushSnapshot(state),
      future: [],
    })
  },
  undo: () => {
    const state = get()
    const previous = state.past.at(-1)
    if (!previous) return
    set({
      objects: previous.objects,
      environment: previous.environment,
      past: state.past.slice(0, -1),
      future: [{ objects: state.objects, environment: state.environment }, ...state.future].slice(0, MAX_HISTORY),
      dirty: true,
    })
  },

  redo: () => {
    const state = get()
    const next = state.future[0]
    if (!next) return
    set({
      objects: next.objects,
      environment: next.environment,
      future: state.future.slice(1),
      past: pushSnapshot(state),
      dirty: true,
    })
  },

  applyJointAngles: (objectId, angles) =>
    set((state) => ({
      objects: state.objects.map((obj) =>
        obj.id === objectId && obj.roboticArm
          ? {
              ...obj,
              roboticArm: {
                ...obj.roboticArm,
                jointAngles: obj.roboticArm.jointAngles.map((angle, index) =>
                  angles[index] ?? angle
                ),
              },
            }
          : obj
      ),
      dirty: true,
    })),

  applyBodyPositions: (positions) =>
    set((state) => ({
      objects: state.objects.map((obj) =>
        positions[obj.id]
          ? {
              ...obj,
              transform: { ...obj.transform, position: [...positions[obj.id]] },
            }
          : obj
      ),
    })),

  buildWorkspaceEdits: () => {
    const { objects, viewport, environment } = get()
    const firstArm = objects.find((o) => o.kind === 'robotic-arm')?.roboticArm

    return {
      jointAngles: firstArm ? [...firstArm.jointAngles] : [],
      linkLengths: firstArm ? [...firstArm.linkLengths] : [],
      linkMaterials: firstArm ? [...firstArm.linkMaterials] : [],
      environment,
      scene: {
        objects: objects.map((obj) => hydrateObject(obj)),
        viewport: { ...viewport },
      },
    }
  },

  markSaved: () => set({ dirty: false }),

  importObjects: (incoming) => {
    const state = get()
    const hydrated = incoming.map((obj) => hydrateObject(obj))
    set({
      objects: hydrated,
      selectedObjectId: hydrated[0]?.id ?? null,
      dirty: true,
      past: pushSnapshot(state),
      future: [],
    })
  },

  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
  clearHistory: () => set({ past: [], future: [] }),
  resetHistory: () => set({ past: [], future: [] }),
}))
