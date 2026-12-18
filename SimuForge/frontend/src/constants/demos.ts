import type { Project } from '../types/project'
import { defaultEnvironment } from './environments'
import { createId, nowIso } from '../utils/id'

export interface DemoSpec {
  id: string
  title: string
  subtitle: string
  category: string
  buildProject: () => Project
}

function baseProject(
  name: string,
  description: string,
  category: string,
): Project {
  const t = nowIso()
  return {
    id: createId('project'),
    name,
    description,
    category,
    status: 'in-progress',
    units: 'mm',
    createdAt: t,
    updatedAt: t,
    lastOpenedAt: t,
    versions: [],
    simulationHistory: [],
  }
}

export const DEMO_SCENES: DemoSpec[] = [
  {
    id: 'demo-free-fall',
    title: 'Demo 1: Free-Fall Experiment',
    subtitle: 'Gravity drop of an Aluminium test block onto the ground plane.',
    category: 'Structural',
    buildProject: () => {
      const env = defaultEnvironment()
      return {
        ...baseProject(
          'Demo 1: Free-Fall Experiment',
          'Aluminium test block dropped from height under Earth gravity (-9.81 m/s²).',
          'Structural',
        ),
        environment: env,
        workspaceEdits: {
          jointAngles: [],
          linkLengths: [],
          linkMaterials: [],
          environment: env,
          scene: {
            viewport: { renderMode: 'solid', showGrid: true, showAxes: true, snapToGrid: false },
            objects: [
              {
                id: 'demo-fall-box',
                name: 'Drop Block',
                kind: 'box',
                role: 'prototype',
                visible: true,
                locked: false,
                material: 'Aluminium',
                colorOverride: '#60a5fa',
                roughness: 0.35,
                metalness: 0.7,
                opacity: 1,
                emissive: '#000000',
                transform: { position: [0, 3.0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                dimensions: { width: 120, height: 120, depth: 120, radius: 60, tubeRadius: 20, teeth: 16 },
              },
            ],
          },
        },
      }
    },
  },
  {
    id: 'demo-collision',
    title: 'Demo 2: Collision Experiment',
    subtitle: 'Two rigid bodies interacting with real contact forces and obstacle.',
    category: 'Mechanical',
    buildProject: () => {
      const env = {
        ...defaultEnvironment(),
        obstacles: [
          {
            id: 'obs-bumper',
            name: 'Target Wall',
            shape: 'wall' as const,
            position: [0.35, 0.25, 0] as [number, number, number],
            rotation: [0, 0, 0] as [number, number, number],
            size: [0.15, 0.5, 1.0] as [number, number, number],
            color: '#f59e0b',
          },
        ],
      }
      return {
        ...baseProject(
          'Demo 2: Collision Experiment',
          'Moving striker sphere colliding with a free block and a static wall.',
          'Mechanical',
        ),
        environment: env,
        workspaceEdits: {
          jointAngles: [],
          linkLengths: [],
          linkMaterials: [],
          environment: env,
          scene: {
            viewport: { renderMode: 'solid', showGrid: true, showAxes: true, snapToGrid: false },
            objects: [
              {
                id: 'demo-striker',
                name: 'Striker Sphere',
                kind: 'sphere',
                role: 'prototype',
                visible: true,
                locked: false,
                material: 'Steel',
                colorOverride: '#38bdf8',
                roughness: 0.25,
                metalness: 0.85,
                opacity: 1,
                emissive: '#000000',
                transform: { position: [-2.0, 0.65, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                dimensions: { width: 120, height: 120, depth: 120, radius: 60, tubeRadius: 20, teeth: 16 },
              },
              {
                id: 'demo-target-box',
                name: 'Target Block',
                kind: 'box',
                role: 'prototype',
                visible: true,
                locked: false,
                material: 'Aluminium',
                colorOverride: '#cbd5e1',
                roughness: 0.4,
                metalness: 0.65,
                opacity: 1,
                emissive: '#000000',
                transform: { position: [0.5, 0.65, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                dimensions: { width: 120, height: 120, depth: 120, radius: 60, tubeRadius: 20, teeth: 16 },
              },
            ],
          },
        },
      }
    },
  },
  {
    id: 'demo-inclined-plane',
    title: 'Demo 3: Inclined Plane',
    subtitle: 'Steel block sliding down a 20° inclined ramp under gravity.',
    category: 'Mechanical',
    buildProject: () => {
      const env = {
        ...defaultEnvironment(),
        groundFriction: 0.35,
        obstacles: [
          {
            id: 'obs-ramp',
            name: '20° Ramp',
            shape: 'ramp' as const,
            position: [0, 0.12, 0] as [number, number, number],
            rotation: [0, 0, -20] as [number, number, number],
            size: [1.4, 0.08, 0.6] as [number, number, number],
            color: '#64748b',
            friction: 0.25,
          },
        ],
      }
      return {
        ...baseProject(
          'Demo 3: Inclined Plane',
          'Sliding block on a 20-degree inclined ramp testing friction and gravity.',
          'Mechanical',
        ),
        environment: env,
        workspaceEdits: {
          jointAngles: [],
          linkLengths: [],
          linkMaterials: [],
          environment: env,
          scene: {
            viewport: { renderMode: 'solid', showGrid: true, showAxes: true, snapToGrid: false },
            objects: [
              {
                id: 'demo-slider',
                name: 'Sliding Block',
                kind: 'box',
                role: 'prototype',
                visible: true,
                locked: false,
                material: 'Steel',
                colorOverride: '#f97316',
                roughness: 0.3,
                metalness: 0.8,
                opacity: 1,
                emissive: '#000000',
                transform: { position: [-3.0, 2.4, 0], rotation: [0, 0, -20], scale: [1, 1, 1] },
                dimensions: { width: 120, height: 80, depth: 120, radius: 60, tubeRadius: 20, teeth: 16 },
              },
            ],
          },
        },
      }
    },
  },
  {
    id: 'demo-robotic-arm',
    title: 'Demo 4: Robotic Arm',
    subtitle: '3-DOF articulated robotic arm with revolute hinge actuators.',
    category: 'Robotics',
    buildProject: () => {
      const env = defaultEnvironment()
      return {
        ...baseProject(
          'Demo 4: Robotic Arm',
          '3-DOF articulated robotic arm executing a joint sweep in MuJoCo.',
          'Robotics',
        ),
        environment: env,
        workspaceEdits: {
          jointAngles: [0, 25, -20],
          linkLengths: [120, 100, 90],
          linkMaterials: ['Aluminium', 'Aluminium', 'Aluminium'],
          environment: env,
          scene: {
            viewport: { renderMode: 'solid', showGrid: true, showAxes: true, snapToGrid: false },
            objects: [
              {
                id: 'demo-arm-1',
                name: '3-DOF Robotic Arm',
                kind: 'robotic-arm',
                role: 'prototype',
                visible: true,
                locked: false,
                material: 'Aluminium',
                colorOverride: null,
                roughness: 0.3,
                metalness: 0.8,
                opacity: 1,
                emissive: '#000000',
                transform: { position: [0, 0.2, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                dimensions: { width: 150, height: 300, depth: 150, radius: 75, tubeRadius: 15, teeth: 12 },
                roboticArm: {
                  jointAngles: [0, 25, -20],
                  linkLengths: [120, 100, 90],
                  linkMaterials: ['Aluminium', 'Aluminium', 'Aluminium'],
                  jointLimits: [
                    { min: -160, max: 160 },
                    { min: -120, max: 120 },
                    { min: -140, max: 140 },
                  ],
                },
              },
            ],
          },
        },
      }
    },
  },
  {
    id: 'demo-vehicle',
    title: 'Demo 5: 4-Wheel Vehicle Simulation',
    subtitle: '4-wheel rover with chassis, steering, drive motors, braking, and obstacle.',
    category: 'Robotics',
    buildProject: () => {
      const env = {
        ...defaultEnvironment(),
        groundFriction: 0.9,
        obstacles: [
          {
            id: 'obs-gate',
            name: 'Test Barrier',
            shape: 'box' as const,
            position: [0.85, 0.15, 0] as [number, number, number],
            rotation: [0, 0, 0] as [number, number, number],
            size: [0.2, 0.3, 0.8] as [number, number, number],
            color: '#ef4444',
          },
        ],
      }
      return {
        ...baseProject(
          'Demo 5: 4-Wheel Vehicle Simulation',
          '4-wheel vehicle with actuated wheels, front steering, braking, and barrier interaction.',
          'Robotics',
        ),
        environment: env,
        workspaceEdits: {
          jointAngles: [],
          linkLengths: [],
          linkMaterials: [],
          environment: env,
          scene: {
            viewport: { renderMode: 'solid', showGrid: true, showAxes: true, snapToGrid: false },
            objects: [
              {
                id: 'demo-rover-1',
                name: '4-Wheel Rover',
                kind: 'vehicle',
                role: 'prototype',
                visible: true,
                locked: false,
                material: 'Aluminium',
                colorOverride: '#3b82f6',
                roughness: 0.35,
                metalness: 0.7,
                opacity: 1,
                emissive: '#000000',
                transform: { position: [-2.0, 0.9, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                dimensions: { width: 320, height: 110, depth: 200, radius: 45, tubeRadius: 20, teeth: 16 },
              },
            ],
          },
        },
      }
    },
  },
]
