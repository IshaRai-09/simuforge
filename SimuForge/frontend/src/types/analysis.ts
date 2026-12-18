export type IssueSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info'

export type IssueType =
  | 'object-collision'
  | 'obstacle-collision'
  | 'ground-intersection'
  | 'invalid-placement'
  | 'joint-limit'
  | 'unreachable-target'
  | 'excessive-movement'
  | 'stability'
  | 'robotics-config'
  | 'failed-test'

export interface AnalysisIssue {
  id: string
  type: IssueType
  severity: IssueSeverity
  objectIds: string[]
  title: string
  explanation: string
  correction: string
  timestamp: string
  simulationStep?: number
  problem?: string
  evidence?: string
  rootCause?: string
  expectedImprovement?: string
  proposedPatch?: Record<string, unknown> | null
  verified?: boolean | null
}

export interface ApplyFixComparison {
  beforeContacts: number
  afterContacts: number
  beforeDisplacementM: number
  afterDisplacementM: number
  beforeStability: string
  afterStability: string
  verified: boolean
}
