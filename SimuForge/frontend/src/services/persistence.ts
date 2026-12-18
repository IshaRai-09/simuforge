import type { Project } from '../types/project'
import type { PrototypeConfiguration } from '../pages/PrototypeConfig'
import type { WorkspaceEdits } from '../types/workspace'
import { createId, nowIso } from '../utils/id'
import { defaultEnvironment } from '../constants/environments'

const STORAGE_KEY = 'simuforge-projects-v2'
const LEGACY_KEY = 'simuforge-projects'

interface LegacyProject {
  name?: string
  description?: string
  category?: string
  configuration?: PrototypeConfiguration
  workspaceEdits?: WorkspaceEdits
  id?: string
  status?: Project['status']
  units?: Project['units']
  createdAt?: string
  updatedAt?: string
  lastOpenedAt?: string
  versions?: Project['versions']
  simulationHistory?: Project['simulationHistory']
  environment?: Project['environment']
}

export function migrateProject(raw: LegacyProject, index = 0): Project {
  const timestamp = nowIso()
  return {
    id: raw.id || createId('proj'),
    name: raw.name?.trim() || `Untitled Project ${index + 1}`,
    description: raw.description ?? '',
    category: raw.category || 'General Prototype',
    status: raw.status ?? (raw.workspaceEdits ? 'in-progress' : 'draft'),
    units: raw.units ?? 'mm',
    createdAt: raw.createdAt ?? timestamp,
    updatedAt: raw.updatedAt ?? timestamp,
    lastOpenedAt: raw.lastOpenedAt ?? timestamp,
    configuration: raw.configuration,
    workspaceEdits: raw.workspaceEdits,
    environment: raw.environment ?? defaultEnvironment(),
    versions: raw.versions ?? [],
    simulationHistory: raw.simulationHistory ?? [],
  }
}

export function loadProjects(): Project[] {
  try {
    const current = localStorage.getItem(STORAGE_KEY)
    if (current) {
      const parsed = JSON.parse(current) as LegacyProject[]
      return Array.isArray(parsed) ? parsed.map(migrateProject) : []
    }
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) {
      const parsed = JSON.parse(legacy) as LegacyProject[]
      const migrated = Array.isArray(parsed) ? parsed.map(migrateProject) : []
      saveProjectsLocal(migrated)
      return migrated
    }
  } catch {
    return []
  }
  return []
}

export function saveProjectsLocal(projects: Project[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects))
}

export function duplicateProject(project: Project): Project {
  const timestamp = nowIso()
  return {
    ...structuredClone(project),
    id: createId('proj'),
    name: `${project.name} Copy`,
    createdAt: timestamp,
    updatedAt: timestamp,
    lastOpenedAt: timestamp,
    status: 'draft',
  }
}
