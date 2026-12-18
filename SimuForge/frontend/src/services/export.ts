import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js'
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'
import { buildThreeObjectForSceneObject } from '../scene/geometryBuilders'
import type { Project } from '../types/project'
import type { AnalysisIssue } from '../types/analysis'
import type { EnvironmentConfig } from '../types/environment'
import type { SceneObject } from '../types/workspace'

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function exportProjectJson(project: Project) {
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json',
  })
  downloadBlob(`${slug(project.name)}.project.json`, blob)
}

export function exportSceneJson(objects: SceneObject[], environment: EnvironmentConfig) {
  const blob = new Blob(
    [JSON.stringify({ objects, environment, exportedAt: new Date().toISOString() }, null, 2)],
    { type: 'application/json' }
  )
  downloadBlob('simuforge-scene.json', blob)
}

export function exportMetricsCsv(project: Project) {
  const rows = [
    ['metric', 'value'],
    ['project', project.name],
    ['category', String(project.category)],
    ['status', project.status],
    ['versions', String(project.versions.length)],
    ['simulations', String(project.simulationHistory.length)],
    ['last_simulation_collisions', String(project.simulationHistory.at(-1)?.collisionCount ?? '')],
    ['last_simulation_passed', String(project.simulationHistory.at(-1)?.passed ?? '')],
  ]
  const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\n')
  downloadBlob(`${slug(project.name)}.metrics.csv`, new Blob([csv], { type: 'text/csv' }))
}

export function exportMarkdownReport(project: Project, issues: AnalysisIssue[]) {
  const latestSim = project.simulationHistory.at(-1)
  const markdown = [
    `# SimuForge Prototype Report`,
    ``,
    `**Project:** ${project.name}`,
    `**Description:** ${project.description || 'None'}`,
    `**Category:** ${project.category}`,
    `**Date:** ${new Date().toISOString()}`,
    `**Design version:** ${project.versions.at(-1)?.label ?? 'Working copy'}`,
    `**Environment:** ${project.environment?.name ?? 'Default'}`,
    ``,
    `## Simulation configuration`,
    latestSim
      ? `- Engine: ${latestSim.engine}\n- Kind: ${latestSim.kind}\n- Duration: ${latestSim.durationS}s\n- Stability: ${latestSim.stabilityStatus}`
      : `- No simulation has been run yet.`,
    ``,
    `## Results`,
    latestSim
      ? `- Passed: ${latestSim.passed ? 'yes' : 'no'}\n- Collisions: ${latestSim.collisionCount}\n- Issues: ${latestSim.issueCount}`
      : `- No quantitative results yet.`,
    ``,
    `## Issues detected`,
    ...issues.map(
      (issue) =>
        `- **${issue.severity.toUpperCase()}** ${issue.title}: ${issue.explanation} Suggested correction: ${issue.correction}`
    ),
    ``,
    `## Improvements`,
    `- Iterate on colliding parts before committing to a physical prototype.`,
    `- Compare saved design versions after each test.`,
    ``,
    `## Limitations`,
    `- Frontend simulation uses AABB contacts and explicit Euler integration, not full FEM or fluid dynamics.`,
    `- Inverse kinematics is planar for the first two joints only.`,
  ].join('\n')
  downloadBlob(`${slug(project.name)}.report.md`, new Blob([markdown], { type: 'text/markdown' }))
}

export function captureViewportScreenshot(): boolean {
  const canvas = document.querySelector('.cad-viewport-container canvas') as HTMLCanvasElement | null
  if (!canvas) return false
  canvas.toBlob((blob) => {
    if (blob) downloadBlob('simuforge-viewport.png', blob)
  })
  return true
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'simuforge'
}

export async function exportSceneMesh(
  objects: SceneObject[],
  format: 'gltf' | 'obj' | 'stl'
): Promise<string | null> {
  const scene = new THREE.Scene()
  objects
    .filter((obj) => obj.visible)
    .forEach((obj) => {
      scene.add(buildThreeObjectForSceneObject(obj))
    })

  if (format === 'gltf') {
    const exporter = new GLTFExporter()
    const result = await exporter.parseAsync(scene, { binary: true })
    const buffer = result instanceof ArrayBuffer ? result : new TextEncoder().encode(JSON.stringify(result)).buffer
    downloadBlob('simuforge-scene.glb', new Blob([buffer], { type: 'model/gltf-binary' }))
    return null
  }

  if (format === 'obj') {
    const exporter = new OBJExporter()
    const data = exporter.parse(scene)
    downloadBlob('simuforge-scene.obj', new Blob([data], { type: 'text/plain' }))
    return null
  }

  const exporter = new STLExporter()
  const data = exporter.parse(scene, { binary: false })
  downloadBlob('simuforge-scene.stl', new Blob([data], { type: 'model/stl' }))
  return null
}
