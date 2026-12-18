import type { AnalysisIssue, ApplyFixComparison } from '../types/analysis'
import type { Project } from '../types/project'
import type { SimulationKind, SimulationResultSummary } from '../types/simulation'
import type { EnvironmentConfig } from '../types/environment'
import type { SceneObject } from '../types/workspace'

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api'
const AUTH_TOKEN_KEY = 'simuforge_auth_token'

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token)
    else localStorage.removeItem(AUTH_TOKEN_KEY)
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export interface AuthUser {
  id: string
  email: string | null
  name: string
  accountType?: string
}

export interface AuthSessionResponse {
  user: AuthUser
  token: string
  isGuest: boolean
  guestAiLimit?: number | null
  guestAiUsed?: number | null
  guestAiRemaining?: number | null
}

export interface AuthMeResponse {
  authenticated: boolean
  isGuest: boolean
  user: AuthUser
  guestAiLimit?: number | null
  guestAiUsed?: number | null
  guestAiRemaining?: number | null
}

export interface HealthResponse {
  status: string
  engine: string
  database: string
  pybullet?: boolean
  aiConfigured?: boolean
  aiProvider?: string
}

export interface CopilotAction {
  type: 'set_joint_angle' | 'move_object' | 'set_material'
  objectId?: string
  jointIndex?: number
  angleDeg?: number
  position?: [number, number, number]
  material?: string
}

export interface CopilotResponse {
  reply: string
  provider?: string
  structured: {
    objects?: Array<Record<string, unknown>>
    actions?: CopilotAction[]
    notes?: string
  } | null
}

export interface ApplyFixResult {
  checkpointNote: string
  patchedObjects: SceneObject[]
  before: SimulationResultSummary
  after: SimulationResultSummary | null
  comparison: ApplyFixComparison
  verified: boolean
  remainingIssues: AnalysisIssue[]
  message: string
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const token = getAuthToken()
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  })
  if (!response.ok) {
    const rawText = await response.text()
    let message = rawText || `Request failed: ${response.status}`
    try {
      const parsed = JSON.parse(rawText) as { detail?: string }
      if (parsed?.detail) message = parsed.detail
    } catch {
      // keep rawText
    }
    throw new Error(message)
  }
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/pdf')) {
    return (await response.blob()) as T
  }
  return response.json() as Promise<T>
}

export async function registerUser(payload: {
  email: string
  password: string
  name: string
  accountType: string
}): Promise<AuthSessionResponse> {
  const res = await request<AuthSessionResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  setAuthToken(res.token)
  return res
}

export async function loginUser(payload: {
  email: string
  password: string
}): Promise<AuthSessionResponse> {
  const res = await request<AuthSessionResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  setAuthToken(res.token)
  return res
}

export async function startGuestSession(): Promise<AuthSessionResponse> {
  const res = await request<AuthSessionResponse>('/auth/guest', { method: 'POST' })
  setAuthToken(res.token)
  return res
}

export async function logoutUser(): Promise<void> {
  try {
    await request('/auth/logout', { method: 'POST' })
  } catch {
    // Ignore network failures on logout
  } finally {
    setAuthToken(null)
  }
}

export async function fetchAuthMe(): Promise<AuthMeResponse | null> {
  try {
    return await request<AuthMeResponse>('/auth/me')
  } catch {
    return null
  }
}

export async function fetchHealth(): Promise<HealthResponse | null> {
  try {
    return await request<HealthResponse>('/health')
  } catch {
    return null
  }
}

export async function fetchRemoteProjects(): Promise<Project[] | null> {
  try {
    return await request<Project[]>('/projects')
  } catch {
    return null
  }
}

export async function upsertRemoteProject(project: Project): Promise<void> {
  try {
    await request(`/projects/${project.id}`, {
      method: 'PUT',
      body: JSON.stringify(project),
    })
  } catch {
    // Local fallback remains the source of truth.
  }
}

export async function deleteRemoteProject(id: string): Promise<void> {
  try {
    await request(`/projects/${id}`, { method: 'DELETE' })
  } catch {
    // Ignore offline deletion failures.
  }
}

export async function runRemoteSimulation(payload: {
  objects: SceneObject[]
  environment: EnvironmentConfig
  kind: SimulationKind
  durationS: number
  projectName?: string
}): Promise<SimulationResultSummary> {
  return request<SimulationResultSummary>('/simulations', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function runRemoteAnalysis(payload: unknown): Promise<AnalysisIssue[] | null> {
  try {
    return await request<AnalysisIssue[]>('/analysis', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  } catch {
    return null
  }
}

export async function runPhysicsAnalysis(payload: {
  objects: SceneObject[]
  environment: EnvironmentConfig
  kind?: SimulationKind
  durationS?: number
  projectName?: string
}): Promise<{ simulation: SimulationResultSummary; findings: AnalysisIssue[] }> {
  return request('/analysis/physics', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function refinePrototypeConfig(payload: {
  prompt: string
  currentSpec: Record<string, unknown>
  category: string
}): Promise<{ spec: Record<string, unknown>; diff: { summary: string; changedFields: string[] } }> {
  return request('/copilot/prototype/refine', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function applyBatchRemoteFixes(payload: {
  objects: SceneObject[]
  environment: EnvironmentConfig
  findings: AnalysisIssue[]
  kind: SimulationKind
  duration_s: number
  project_name?: string
  approved: boolean
}): Promise<ApplyFixResult> {
  return request<ApplyFixResult>('/analysis/apply-batch', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function saveBaseline(payload: {
  projectId: string
  category: string
  name: string
  payload: Record<string, unknown>
}): Promise<Record<string, unknown>> {
  return request('/baselines', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function fetchBaselines(category?: string): Promise<Array<Record<string, unknown>>> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : ''
  return request(`/baselines${qs}`)
}

export async function applyRemoteFix(payload: {
  objects: SceneObject[]
  environment: EnvironmentConfig
  finding: AnalysisIssue
  kind?: SimulationKind
  duration_s?: number
  project_name?: string
  approved: boolean
}): Promise<ApplyFixResult> {
  return request('/analysis/apply-fix', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function sendCopilotMessage(payload: {
  message: string
  history?: Array<{ role: string; content: string }>
  project?: Project
  objects?: SceneObject[]
  environment?: EnvironmentConfig
  issues?: AnalysisIssue[]
  simulation?: SimulationResultSummary | null
}): Promise<CopilotResponse> {
  return request('/copilot', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function explainAnalysisWithAI(payload: {
  findings: AnalysisIssue[]
  simulation?: SimulationResultSummary | null
  objects: SceneObject[]
}): Promise<{ reply: string }> {
  return request('/analysis/explain', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function generatePrototypeConfig(prompt: string, category: string): Promise<Record<string, unknown>> {
  return request('/copilot/prototype', {
    method: 'POST',
    body: JSON.stringify({ prompt, category }),
  })
}

export async function downloadReportPdf(
  project: Project,
  issues: AnalysisIssue[],
  comparison?: ApplyFixComparison | null,
): Promise<Blob> {
  return request('/reports/pdf', {
    method: 'POST',
    body: JSON.stringify({ project, issues, comparison }),
  })
}
