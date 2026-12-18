import { useEffect, useMemo, useState } from 'react'
import './App.css'
import Dashboard from './pages/Dashboard'
import Workspace3D from './pages/Workspace3D'
import ProjectWizard, { type WizardData } from './pages/ProjectWizard'
import EnvironmentLab from './pages/EnvironmentLab'
import SimulationLab from './pages/SimulationLab'
import AnalysisLab from './pages/AnalysisLab'
import ReportLab from './pages/ReportLab'
import CopilotLab from './pages/CopilotLab'
import type { Project, DesignVersion, ProjectUnits } from './types/project'
import type { WorkspaceEdits, SceneObject } from './types/workspace'
import type { AnalysisIssue, ApplyFixComparison } from './types/analysis'
import type { SimulationResultSummary } from './types/simulation'
import { loadProjects, saveProjectsLocal } from './services/persistence'
import { defaultEnvironment } from './constants/environments'
import { createId, nowIso } from './utils/id'
import { DEMO_SCENES, type DemoSpec } from './constants/demos'
import { useWorkspaceStore } from './store/useWorkspaceStore'
import { analyzeScene } from './services/analysis'
import {
  deleteRemoteProject,
  fetchAuthMe,
  fetchRemoteProjects,
  logoutUser,
  upsertRemoteProject,
  type AuthMeResponse,
  type AuthSessionResponse,
} from './services/api'
import AuthModal from './components/AuthModal'

type Page = 'dashboard' | 'wizard' | 'workspace' | 'environment' | 'simulation' | 'analysis' | 'report' | 'copilot'
const workflow: { id: Page; label: string }[] = [
  { id: 'workspace', label: 'Design' },
  { id: 'environment', label: 'Environment' },
  { id: 'simulation', label: 'Simulation' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'report', label: 'Report' },
  { id: 'copilot', label: 'Copilot' },
]

function createVersion(
  project: Project,
  edits: WorkspaceEdits,
  environment: Project['environment'],
  issues: AnalysisIssue[],
  simulation?: SimulationResultSummary,
  notes?: string,
): DesignVersion {
  return {
    id: createId('version'),
    label: `Version ${project.versions.length + 1}`,
    createdAt: nowIso(),
    notes: notes ?? (simulation ? `Saved after ${simulation.kind} simulation` : 'Saved design checkpoint'),
    workspaceEdits: structuredClone(edits),
    environment: structuredClone(environment ?? defaultEnvironment()),
    simulation: simulation ?? null,
    issues: structuredClone(issues),
  }
}

function getScene(project: Project): SceneObject[] {
  return project.workspaceEdits?.scene?.objects ?? []
}

function App() {
  const [page, setPage] = useState<Page>('dashboard')
  const [projects, setProjects] = useState<Project[]>(() => loadProjects())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [lastComparison, setLastComparison] = useState<ApplyFixComparison | null>(null)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authState, setAuthState] = useState<AuthMeResponse | null>(null)
  const selected = projects.find((p) => p.id === selectedId) ?? null
  const buildWorkspaceEdits = useWorkspaceStore((s) => s.buildWorkspaceEdits)
  const storeProjectId = useWorkspaceStore((s) => s.activeProjectId)

  const syncProjectsFromRemote = () => {
    fetchRemoteProjects().then((remote) => {
      if (!remote) return
      setProjects((local) => {
        const byId = new Map(remote.map((p) => [p.id, p]))
        local.forEach((p) => {
          if (!byId.has(p.id)) byId.set(p.id, p)
        })
        return Array.from(byId.values())
      })
    })
  }

  useEffect(() => {
    fetchAuthMe().then((me) => {
      if (me) setAuthState(me)
    })
  }, [])

  function handleAuthenticated(session: AuthSessionResponse) {
    setAuthState({
      authenticated: true,
      isGuest: session.isGuest,
      user: session.user,
      guestAiLimit: session.guestAiLimit,
      guestAiUsed: session.guestAiUsed,
      guestAiRemaining: session.guestAiRemaining,
    })
    syncProjectsFromRemote()
  }

  async function handleLogout() {
    await logoutUser()
    setAuthState(null)
    setSelectedId(null)
    setPage('dashboard')
    const remote = await fetchRemoteProjects()
    if (remote) {
      setProjects(remote)
    }
  }

  useEffect(() => {
    try {
      saveProjectsLocal(projects)
    } catch (err) {
      console.warn('Project local save failed', err)
    }
  }, [projects])

  useEffect(() => {
    let cancelled = false
    fetchRemoteProjects().then((remote) => {
      if (cancelled || !remote) return
      setProjects((local) => {
        const byId = new Map(remote.map((p) => [p.id, p]))
        local.forEach((p) => byId.set(p.id, p))
        return Array.from(byId.values())
      })
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    projects.forEach((project) => {
      void upsertRemoteProject(project)
    })
  }, [projects])

  function updateProject(id: string, updater: (p: Project) => Project) {
    setProjects((prev) => prev.map((p) => (p.id === id ? updater(p) : p)))
  }

  function createProject(data: WizardData) {
    const time = nowIso()
    const env = defaultEnvironment()
    const p: Project = {
      id: createId('project'),
      name: data.name,
      description: data.description,
      category: data.category,
      status: 'draft',
      units: 'mm',
      createdAt: time,
      updatedAt: time,
      lastOpenedAt: time,
      configuration: data.configuration,
      environment: env,
      versions: [],
      simulationHistory: [],
    }
    setProjects((prev) => [...prev, p])
    setSelectedId(p.id)
    setPage('workspace')
  }

  function openProjectById(projectId: string) {
    const p = projects.find((item) => item.id === projectId)
    if (!p) return
    setSelectedId(p.id)
    setPage('workspace')
    updateProject(p.id, (x) => ({ ...x, lastOpenedAt: nowIso() }))
  }

  function deleteProject(projectId: string) {
    setProjects((prev) => prev.filter((p) => p.id !== projectId))
    if (selectedId === projectId) {
      setSelectedId(null)
    }
    void deleteRemoteProject(projectId)
  }

  function duplicateProject(projectId: string) {
    const source = projects.find((item) => item.id === projectId)
    if (!source) return
    const time = nowIso()
    const copy: Project = {
      ...structuredClone(source),
      id: createId('project'),
      name: `${source.name} (Copy)`,
      createdAt: time,
      updatedAt: time,
      lastOpenedAt: time,
    }
    setProjects((prev) => [...prev, copy])
  }

  function updateProjectSettings(
    projectId: string,
    updates: { name: string; description: string; category: string; units: ProjectUnits },
  ) {
    updateProject(projectId, (p) => ({
      ...p,
      ...updates,
      updatedAt: nowIso(),
    }))
  }

  function openWorkspace() {
    if (!selected) {
      if (projects.length) {
        setSelectedId(projects.at(-1)!.id)
        setPage('workspace')
        return
      }
      setPage('wizard')
      return
    }
    setPage('workspace')
  }

  function openSection(section: 'simulation' | 'analysis' | 'report' | 'copilot') {
    if (!selected) {
      if (projects.length) {
        setSelectedId(projects.at(-1)!.id)
        setPage(section)
        return
      }
      setPage('wizard')
      return
    }
    setPage(section)
  }

  function saveWorkspace(edits: WorkspaceEdits) {
    if (!selected) return
    const environment = edits.environment ?? selected.environment ?? defaultEnvironment()
    const clean = { ...edits, environment }
    const issues = analyzeScene(clean.scene?.objects ?? [], environment)
    const checkpoint = createVersion(selected, clean, environment, issues)
    updateProject(selected.id, (p) => ({
      ...p,
      workspaceEdits: clean,
      environment,
      versions: [...p.versions, checkpoint],
      status: 'in-progress',
      updatedAt: nowIso(),
    }))
  }

  function currentEdits(): WorkspaceEdits {
    if (!selected) {
      return {
        jointAngles: [],
        linkLengths: [],
        linkMaterials: [],
        scene: {
          objects: [],
          viewport: { renderMode: 'solid', showGrid: true, showAxes: true, snapToGrid: false },
        },
      }
    }
    const storeEdits = buildWorkspaceEdits()
    const useStore = storeProjectId === selected.id && Boolean(storeEdits.scene?.objects?.length)
    const scene = useStore ? storeEdits.scene!.objects : getScene(selected)
    const viewport = storeEdits.scene?.viewport ??
      selected.workspaceEdits?.scene?.viewport ?? {
        renderMode: 'solid',
        showGrid: true,
        showAxes: true,
        snapToGrid: false,
      }
    return {
      ...(selected.workspaceEdits ?? storeEdits),
      ...storeEdits,
      scene: { ...(storeEdits.scene ?? selected.workspaceEdits?.scene), objects: scene, viewport },
      environment: selected.environment ?? defaultEnvironment(),
    }
  }

  function saveEnvironment(env: Project['environment']) {
    if (!selected || !env) return
    const edits = currentEdits()
    const merged = { ...edits, environment: env }
    const issues = analyzeScene(merged.scene?.objects ?? [], env)
    const version = createVersion(selected, merged, env, issues)
    updateProject(selected.id, (p) => ({
      ...p,
      environment: env,
      workspaceEdits: merged,
      versions: [...p.versions, version],
      updatedAt: nowIso(),
      status: 'in-progress',
    }))
    setPage('workspace')
  }

  function runSimulation(result: SimulationResultSummary) {
    if (!selected) return
    const edits = currentEdits()
    const env = selected.environment ?? defaultEnvironment()
    const issues = analyzeScene(edits.scene?.objects ?? [], env)
    const version = createVersion(selected, edits, env, issues, result)
    updateProject(selected.id, (p) => ({
      ...p,
      simulationHistory: [...p.simulationHistory, result],
      versions: [...p.versions, version],
      status: 'simulated',
      updatedAt: nowIso(),
    }))
  }

  function applyAnalysis(
    edits: WorkspaceEdits,
    issues: AnalysisIssue[],
    meta?: { simulation?: SimulationResultSummary | null; comparison?: ApplyFixComparison | null; note?: string },
  ) {
    if (!selected) return
    const env = selected.environment ?? defaultEnvironment()
    const preCheckpoint = createVersion(
      selected,
      currentEdits(),
      env,
      issues,
      undefined,
      'Pre-fix checkpoint',
    )
    const afterCheckpoint = createVersion(
      { ...selected, versions: [...selected.versions, preCheckpoint] },
      edits,
      env,
      issues,
      meta?.simulation ?? undefined,
      meta?.note ?? 'Applied verified fix',
    )
    if (meta?.comparison) {
      setLastComparison(meta.comparison)
    }
    updateProject(selected.id, (p) => ({
      ...p,
      workspaceEdits: edits,
      simulationHistory: meta?.simulation ? [...p.simulationHistory, meta.simulation] : p.simulationHistory,
      versions: [...p.versions, preCheckpoint, afterCheckpoint],
      status: 'analyzed',
      updatedAt: nowIso(),
    }))
    setPage('workspace')
  }

  function applyCopilotSceneObjects(newObjects: SceneObject[], note?: string) {
    if (!selected) return
    const edits = currentEdits()
    const env = selected.environment ?? defaultEnvironment()
    const existing = edits.scene?.objects ?? []
    const mergedObjects = [...existing, ...newObjects]
    const nextEdits: WorkspaceEdits = {
      ...edits,
      scene: {
        objects: mergedObjects,
        viewport: edits.scene?.viewport ?? {
          renderMode: 'solid',
          showGrid: true,
          showAxes: true,
          snapToGrid: false,
        },
      },
      environment: env,
    }
    const issues = analyzeScene(mergedObjects, env)
    const version = createVersion(selected, nextEdits, env, issues, undefined, note ?? 'Copilot scene update')
    updateProject(selected.id, (p) => ({
      ...p,
      workspaceEdits: nextEdits,
      versions: [...p.versions, version],
      status: 'in-progress',
      updatedAt: nowIso(),
    }))
    setPage('workspace')
  }

  function restoreVersion(version: DesignVersion) {
    if (!selected) return
    const restored = structuredClone(version.workspaceEdits)
    const env = structuredClone(version.environment)
    const restoreCheckpoint = createVersion(selected, restored, env, version.issues, undefined, `Restored ${version.label}`)
    updateProject(selected.id, (p) => ({
      ...p,
      workspaceEdits: restored,
      environment: env,
      versions: [...p.versions, restoreCheckpoint],
      updatedAt: nowIso(),
      status: 'in-progress',
    }))
    setPage('workspace')
  }

  function openSimulation() {
    if (!selected) {
      setPage('wizard')
      return
    }
    const edits = currentEdits()
    if (!edits.scene?.objects.length) {
      setPage('workspace')
      return
    }
    saveWorkspace(edits)
    setPage('simulation')
  }

  function onExecuteSimulation() {
    if (selected) {
      openSimulation()
    } else if (projects.length) {
      const latest = projects.at(-1)!
      setSelectedId(latest.id)
      setPage('simulation')
    } else {
      setPage('wizard')
    }
  }

  function handleSaveAllProjects() {
    saveProjectsLocal(projects)
    projects.forEach((project) => {
      void upsertRemoteProject(project)
    })
  }

  function createDemoProject(demo: DemoSpec) {
    const project = demo.buildProject()
    setProjects((prev) => [...prev, project])
    setSelectedId(project.id)
    setPage('workspace')
  }

  function backToDashboard() {
    setPage('dashboard')
  }

  const liveEdits = buildWorkspaceEdits()
  const objects = useMemo(() => {
    if (!selected) return []
    const saved = getScene(selected)
    if (saved.length) return saved
    if (page !== 'dashboard' && page !== 'wizard') return liveEdits.scene?.objects ?? []
    return []
  }, [selected, page, liveEdits])

  const environment = selected?.environment ?? defaultEnvironment()
  const currentIssues = selected ? analyzeScene(objects, environment) : []

  return (
    <>
      {page === 'dashboard' && (
        <Dashboard
          onExecuteSimulation={onExecuteSimulation}
          onOpenCreateProject={() => setPage('wizard')}
          onOpenWorkspace={openWorkspace}
          onOpenProject={openProjectById}
          onDeleteProject={deleteProject}
          onDuplicateProject={duplicateProject}
          onUpdateProjectSettings={updateProjectSettings}
          onOpenSection={openSection}
          onSaveProject={handleSaveAllProjects}
          onLaunchDemo={createDemoProject}
          demos={DEMO_SCENES}
          projects={projects}
          authState={authState}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLogout={() => void handleLogout()}
        />
      )}
      {authModalOpen && (
        <AuthModal
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      )}
      {page === 'wizard' && <ProjectWizard onBack={backToDashboard} onCreate={createProject} />}
      {selected && page !== 'dashboard' && page !== 'wizard' && (
        <div className="sf-nav-strip">
          <button className="sf-nav-project" onClick={backToDashboard}>
            ⌂ Dashboard <span> / {selected.name}</span>
          </button>
          <div className="sf-nav-tabs">
            {workflow.map((item) => (
              <button
                key={item.id}
                className={page === item.id ? 'active' : ''}
                onClick={() => {
                  if (item.id === 'simulation') openSimulation()
                  else if (item.id === 'report') {
                    saveWorkspace(currentEdits())
                    setPage('report')
                  } else setPage(item.id)
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {selected && page === 'workspace' && (
        <Workspace3D
          key={selected.id}
          projectId={selected.id}
          projectName={selected.name}
          projectCategory={selected.category}
          configuration={selected.configuration}
          initialEdits={selected.workspaceEdits}
          onSave={saveWorkspace}
          onBack={backToDashboard}
        />
      )}
      {selected && page === 'environment' && (
        <EnvironmentLab
          value={environment}
          onSave={saveEnvironment}
          onBack={() => setPage('workspace')}
        />
      )}
      {selected && page === 'simulation' && (
        <SimulationLab
          objects={objects.length ? objects : currentEdits().scene?.objects ?? []}
          environment={environment}
          latest={selected.simulationHistory.at(-1)}
          projectName={selected.name}
          onRun={runSimulation}
          onBack={() => setPage('workspace')}
        />
      )}
      {selected && page === 'analysis' && (
        <AnalysisLab
          objects={objects}
          environment={environment}
          latestSimulation={selected.simulationHistory.at(-1)}
          projectName={selected.name}
          onApply={applyAnalysis}
          onBack={() => setPage('workspace')}
        />
      )}
      {selected && page === 'report' && (
        <ReportLab
          project={selected}
          issues={currentIssues}
          comparison={lastComparison}
          onRestoreVersion={restoreVersion}
          onBack={() => setPage('workspace')}
        />
      )}
      {selected && page === 'copilot' && (
        <CopilotLab
          project={selected}
          issues={currentIssues}
          onApplyObjects={applyCopilotSceneObjects}
          onBack={() => setPage('workspace')}
        />
      )}
    </>
  )
}

export default App
