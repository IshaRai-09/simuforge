import type { PrototypeConfiguration } from '../pages/PrototypeConfig'
import type { EnvironmentConfig } from './environment'
import type { AnalysisIssue } from './analysis'
import type { SimulationResultSummary } from './simulation'
import type { WorkspaceEdits } from './workspace'

export const PROJECT_CATEGORIES = [
  'Robotics',
  'Mechanical',
  'Structural',
  'Product Design',
  'Electronics',
  'Aerospace',
  'Research',
  'General Prototype',
] as const

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number] | string

export type ProjectStatus = 'draft' | 'in-progress' | 'simulated' | 'analyzed'

export type ProjectUnits = 'mm' | 'm'

export interface DesignVersion {
  id: string
  label: string
  createdAt: string
  notes: string
  workspaceEdits: WorkspaceEdits
  environment: EnvironmentConfig
  simulation?: SimulationResultSummary | null
  issues: AnalysisIssue[]
}

export interface Project {
  id: string
  name: string
  description: string
  category: ProjectCategory
  status: ProjectStatus
  units: ProjectUnits
  createdAt: string
  updatedAt: string
  lastOpenedAt: string
  configuration?: PrototypeConfiguration
  workspaceEdits?: WorkspaceEdits
  environment?: EnvironmentConfig
  versions: DesignVersion[]
  simulationHistory: SimulationResultSummary[]
}

export interface ProjectTemplate {
  id: string
  name: string
  description: string
  category: ProjectCategory
  configuration: PrototypeConfiguration
}
