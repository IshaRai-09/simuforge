import type { EnvironmentConfig, EnvironmentPresetId } from '../types/environment'
import { createId } from '../utils/id'

export function defaultEnvironment(): EnvironmentConfig {
  return {
    presetId: 'indoor-lab',
    name: 'Indoor Lab',
    gravity: [0, -9.81, 0],
    hasGroundPlane: true,
    groundColor: '#1e293b',
    environmentSize: 8,
    lightingIntensity: 1.6,
    ambientColor: '#dbeafe',
    obstacles: [],
  }
}

export function environmentFromPreset(id: EnvironmentPresetId): EnvironmentConfig {
  switch (id) {
    case 'warehouse':
      return {
        presetId: id,
        name: 'Warehouse',
        gravity: [0, -9.81, 0],
        hasGroundPlane: true,
        groundColor: '#334155',
        environmentSize: 14,
        lightingIntensity: 1.2,
        ambientColor: '#cbd5e1',
        obstacles: [
          {
            id: createId('obs'),
            name: 'Pallet Stack',
            shape: 'box',
            position: [2.2, 0.6, -1.4],
            rotation: [0, 0, 0],
            size: [1.2, 1.2, 0.9],
            color: '#92400e',
          },
          {
            id: createId('obs'),
            name: 'Aisle Wall',
            shape: 'wall',
            position: [-3.2, 1.0, 0],
            rotation: [0, 0, 0],
            size: [0.16, 2.0, 4.5],
            color: '#64748b',
          },
        ],
      }
    case 'robotics-arena':
      return {
        presetId: id,
        name: 'Robotics Test Arena',
        gravity: [0, -9.81, 0],
        hasGroundPlane: true,
        groundColor: '#111827',
        environmentSize: 10,
        lightingIntensity: 1.8,
        ambientColor: '#93c5fd',
        obstacles: [
          {
            id: createId('obs'),
            name: 'Safety Post',
            shape: 'cylinder',
            position: [-1.1, 0.45, 0.8],
            rotation: [0, 0, 0],
            size: [0.16, 0.9, 0.16],
            color: '#f59e0b',
          },
          {
            id: createId('obs'),
            name: 'Inspection Table',
            shape: 'platform',
            position: [1.2, 0.18, 0],
            rotation: [0, 0, 0],
            size: [0.9, 0.36, 0.7],
            color: '#475569',
          },
          {
            id: createId('obs'),
            name: 'Test Barrier',
            shape: 'wall',
            position: [0.4, 0.35, -1.4],
            rotation: [0, 18, 0],
            size: [1.4, 0.7, 0.12],
            color: '#ef4444',
          },
        ],
      }
    case 'factory':
      return {
        presetId: id,
        name: 'Factory Floor',
        gravity: [0, -9.81, 0],
        hasGroundPlane: true,
        groundColor: '#1e293b',
        groundFriction: 0.7,
        environmentSize: 16,
        lightingIntensity: 1.5,
        ambientColor: '#e2e8f0',
        obstacles: [
          {
            id: createId('obs'),
            name: 'Conveyor Frame',
            shape: 'platform',
            position: [0, 0.25, 1.5],
            rotation: [0, 0, 0],
            size: [3.2, 0.5, 0.9],
            color: '#475569',
          },
          {
            id: createId('obs'),
            name: 'Safety Guard',
            shape: 'wall',
            position: [2.8, 0.75, 0],
            rotation: [0, 0, 0],
            size: [0.15, 1.5, 3.6],
            color: '#eab308',
          },
        ],
      }
    case 'road':
      return {
        presetId: id,
        name: 'Road Track',
        gravity: [0, -9.81, 0],
        hasGroundPlane: true,
        groundColor: '#1f2937',
        groundFriction: 0.95,
        environmentSize: 20,
        lightingIntensity: 1.9,
        ambientColor: '#fef3c7',
        obstacles: [
          {
            id: createId('obs'),
            name: 'North Curb',
            shape: 'wall',
            position: [0, 0.15, -2.5],
            rotation: [0, 0, 0],
            size: [14, 0.3, 0.2],
            color: '#9ca3af',
          },
          {
            id: createId('obs'),
            name: 'South Curb',
            shape: 'wall',
            position: [0, 0.15, 2.5],
            rotation: [0, 0, 0],
            size: [14, 0.3, 0.2],
            color: '#9ca3af',
          },
        ],
      }
    case 'obstacle-course':
      return {
        presetId: id,
        name: 'Obstacle Course',
        gravity: [0, -9.81, 0],
        hasGroundPlane: true,
        groundColor: '#0f172a',
        groundFriction: 0.8,
        environmentSize: 14,
        lightingIntensity: 1.7,
        ambientColor: '#bae6fd',
        obstacles: [
          {
            id: createId('obs'),
            name: 'Launch Ramp',
            shape: 'ramp',
            position: [1.4, 0.18, 0],
            rotation: [0, 0, 15],
            size: [1.6, 0.12, 1.2],
            color: '#38bdf8',
          },
          {
            id: createId('obs'),
            name: 'Slalom Pillar 1',
            shape: 'cylinder',
            position: [3.2, 0.5, 0.8],
            rotation: [0, 0, 0],
            size: [0.35, 1.0, 0.35],
            color: '#f97316',
          },
          {
            id: createId('obs'),
            name: 'Slalom Pillar 2',
            shape: 'cylinder',
            position: [4.8, 0.5, -0.7],
            rotation: [0, 0, 0],
            size: [0.35, 1.0, 0.35],
            color: '#f97316',
          },
        ],
      }
    case 'outdoor-terrain':
      return {
        presetId: id,
        name: 'Outdoor Terrain',
        gravity: [0, -9.81, 0],
        hasGroundPlane: true,
        groundColor: '#3f6212',
        environmentSize: 16,
        lightingIntensity: 2.1,
        ambientColor: '#fde68a',
        obstacles: [
          {
            id: createId('obs'),
            name: 'Terrain Mound',
            shape: 'sphere',
            position: [1.8, 0.35, 1.2],
            rotation: [0, 0, 0],
            size: [0.9, 0.7, 0.9],
            color: '#65a30d',
          },
          {
            id: createId('obs'),
            name: 'Approach Ramp',
            shape: 'ramp',
            position: [-1.4, 0.22, 0],
            rotation: [0, 0, -16],
            size: [2.2, 0.08, 1.1],
            color: '#78716c',
          },
        ],
      }
    case 'custom':
      return {
        ...defaultEnvironment(),
        presetId: 'custom',
        name: 'Custom',
        obstacles: [],
      }
    case 'indoor-lab':
    default:
      return {
        ...defaultEnvironment(),
        obstacles: [
          {
            id: createId('obs'),
            name: 'Lab Bench',
            shape: 'platform',
            position: [1.6, 0.2, -0.8],
            rotation: [0, 0, 0],
            size: [1.4, 0.4, 0.7],
            color: '#334155',
          },
        ],
      }
  }
}
