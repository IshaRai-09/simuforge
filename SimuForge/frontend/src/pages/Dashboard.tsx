import { useEffect, useMemo, useState } from 'react'
import '../App.css'
import type { Project, ProjectUnits } from '../types/project'
import { PROJECT_CATEGORIES } from '../types/project'
import type { DemoSpec } from '../constants/demos'
import { fetchHealth, type AuthMeResponse, type HealthResponse } from '../services/api'

interface DashboardProps {
  onExecuteSimulation: () => void
  onOpenCreateProject: () => void
  onOpenWorkspace: () => void
  onOpenProject: (projectId: string) => void
  onDeleteProject: (projectId: string) => void
  onDuplicateProject: (projectId: string) => void
  onUpdateProjectSettings: (
    projectId: string,
    updates: { name: string; description: string; category: string; units: ProjectUnits },
  ) => void
  onOpenSection: (section: 'simulation' | 'analysis' | 'report' | 'copilot') => void
  onSaveProject: () => void
  onLaunchDemo: (demo: DemoSpec) => void
  demos: DemoSpec[]
  projects: Project[]
  authState?: AuthMeResponse | null
  onOpenAuth?: () => void
  onLogout?: () => void
}

function Dashboard({
  onExecuteSimulation,
  onOpenCreateProject,
  onOpenWorkspace,
  onOpenProject,
  onDeleteProject,
  onDuplicateProject,
  onUpdateProjectSettings,
  onOpenSection,
  onSaveProject,
  onLaunchDemo,
  demos,
  projects,
  authState,
  onOpenAuth,
  onLogout,
}: DashboardProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [sortBy, setSortBy] = useState<'modified' | 'created' | 'name'>('modified')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [saveToast, setSaveToast] = useState<string | null>(null)

  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editCategory, setEditCategory] = useState('Robotics')
  const [editUnits, setEditUnits] = useState<ProjectUnits>('mm')

  useEffect(() => {
    let cancelled = false
    fetchHealth().then((res) => {
      if (!cancelled) setHealth(res)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const savedModelCount = projects.reduce((count, project) => {
    const objectCount = project.workspaceEdits?.scene?.objects.length
    if (objectCount && objectCount > 0) return count + objectCount
    return project.workspaceEdits ? count + 1 : count
  }, 0)

  const totalSimulations = projects.reduce(
    (count, project) => count + (project.simulationHistory?.length ?? 0),
    0,
  )

  const sortedProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const filtered = projects.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      )
    })
    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name)
      if (sortBy === 'created') {
        return (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
      }
      const timeA = Date.parse(a.lastOpenedAt || a.updatedAt || a.createdAt || '') || 0
      const timeB = Date.parse(b.lastOpenedAt || b.updatedAt || b.createdAt || '') || 0
      return timeB - timeA
    })
  }, [projects, searchQuery, categoryFilter, sortBy])

  function openProjectSettings(project: Project) {
    setEditingProject(project)
    setEditName(project.name)
    setEditDescription(project.description || '')
    setEditCategory(project.category || 'Robotics')
    setEditUnits(project.units || 'mm')
  }

  function handleSaveProjectSettings(event: React.FormEvent) {
    event.preventDefault()
    if (!editingProject || !editName.trim()) return
    onUpdateProjectSettings(editingProject.id, {
      name: editName.trim(),
      description: editDescription.trim(),
      category: editCategory,
      units: editUnits,
    })
    setEditingProject(null)
  }

  function handleQuickSave() {
    onSaveProject()
    setSaveToast('Projects saved & synced.')
    window.setTimeout(() => setSaveToast(null), 2400)
  }

  return (
    <div className="app-container">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">S</div>
          <div>
            <h2>SimuForge</h2>
            <span>VIRTUAL PROTOTYPING</span>
          </div>
        </div>

        <nav className="navigation">
          <p className="nav-heading">WORKSPACE</p>

          <a href="#dashboard" className="nav-item active">
            <span>⌂</span> Dashboard
          </a>

          <a href="#projects" className="nav-item">
            <span>▦</span> My Projects
          </a>

          <a
            href="#workspace"
            className="nav-item"
            onClick={(event) => {
              event.preventDefault()
              onOpenWorkspace()
            }}
          >
            <span>⬡</span> 3D Workspace
          </a>

          <a
            href="#simulations"
            className="nav-item"
            onClick={(event) => {
              event.preventDefault()
              onExecuteSimulation()
            }}
          >
            <span>◈</span> Simulations
          </a>

          <p className="nav-heading">PREFERENCES</p>

          <a
            href="#settings"
            className="nav-item"
            onClick={(event) => {
              event.preventDefault()
              setSettingsOpen(true)
            }}
          >
            <span>⚙</span> Settings
          </a>
        </nav>

        <div className="sidebar-footer">
          <div className="profile-avatar">
            {(authState?.user?.name?.[0] || 'G').toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong>{authState?.authenticated && !authState.isGuest ? authState.user.name : 'Guest Mode'}</strong>
            <span>
              {authState?.authenticated && !authState.isGuest
                ? authState.user.email
                : authState?.guestAiRemaining != null
                  ? `${authState.guestAiRemaining}/2 AI gens left`
                  : health ? 'API Connected' : 'Local Mode'}
            </span>
          </div>
          {authState?.authenticated && !authState.isGuest ? (
            <button type="button" className="sf-btn-sm" onClick={onLogout} title="Sign out">
              Out
            </button>
          ) : (
            <button type="button" className="sf-btn-sm" onClick={onOpenAuth} title="Sign in or register">
              Sign in
            </button>
          )}
        </div>
      </aside>

      <main className="main-content" id="dashboard">
        <header className="topbar">
          <div>
            <span className="breadcrumb">Workspace / Dashboard</span>
          </div>

          <div className="topbar-right">
            <span className="status-dot"></span>
            <span>
              {health
                ? `${health.engine} · ${health.database}${health.aiConfigured ? ` · AI: ${health.aiProvider}` : ' · AI Key Unset'}`
                : 'Local Offline Mode'}
            </span>
          </div>
        </header>

        <section className="welcome-section">
          <div>
            <p className="eyebrow">YOUR ENGINEERING WORKSPACE</p>
            <h1>Welcome to SimuForge</h1>
            <p className="welcome-description">
              Design, visualize, simulate physics, and validate your virtual prototypes.
            </p>
          </div>

          <div className="welcome-actions">
            <button type="button" className="secondary-button" onClick={onOpenWorkspace}>
              Open 3D Workspace
            </button>

            <button type="button" className="primary-button" onClick={onOpenCreateProject}>
              + Create New Project
            </button>
          </div>
        </section>

        <section className="stats-grid">
          <div className="stat-card">
            <span>Total Projects</span>
            <h2>{projects.length}</h2>
            <p>Your created projects</p>
          </div>

          <div className="stat-card">
            <span>Physics Simulations</span>
            <h2>{totalSimulations}</h2>
            <p>Recorded simulation runs</p>
          </div>

          <div className="stat-card">
            <span>Saved Models</span>
            <h2>{savedModelCount}</h2>
            <p>Your 3D prototype parts</p>
          </div>
        </section>

        <section className="projects-section" id="projects">
          <div className="section-heading">
            <div>
              <h2>Recent Projects</h2>
              <p>Ordered by most recently opened</p>
            </div>

            <span>
              {sortedProjects.length} of {projects.length} Projects
            </span>
          </div>

          {projects.length > 0 && (
            <div className="sf-dash-toolbar">
              <input
                type="search"
                className="sf-dash-search"
                placeholder="Search projects by name, description, or category…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search projects"
              />
              <select
                className="sf-dash-search"
                style={{ flex: '0 0 190px' }}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
              >
                <option value="All">All Categories</option>
                {PROJECT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                className="sf-dash-search"
                style={{ flex: '0 0 165px' }}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'modified' | 'created' | 'name')}
                aria-label="Sort projects"
              >
                <option value="modified">Sort: Modified</option>
                <option value="created">Sort: Created</option>
                <option value="name">Sort: Name</option>
              </select>
              {saveToast && <span className="sf-health-pill ok">{saveToast}</span>}
            </div>
          )}

          {projects.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">⬡</div>
              <h3>No projects yet</h3>
              <p>Start by creating your first virtual prototype. Your projects will appear here.</p>
              <button type="button" className="secondary-button" onClick={onOpenCreateProject}>
                Create your first project
              </button>
            </div>
          ) : sortedProjects.length === 0 ? (
            <div className="empty-state">
              <h3>No matching projects</h3>
              <p>No projects matched &ldquo;{searchQuery}&rdquo;.</p>
              <button type="button" className="secondary-button" onClick={() => setSearchQuery('')}>
                Clear search
              </button>
            </div>
          ) : (
            <div className="quick-grid">
              {sortedProjects.map((project) => (
                <div className="quick-card project-card" key={project.id}>
                  <span>⬡</span>
                  <h3>{project.name}</h3>
                  <p>{project.description || 'No description provided.'}</p>

                  <div className="sf-badge-row">
                    <small className="sf-badge">{project.category}</small>
                    <small className="sf-badge">{project.status}</small>
                    <small className="sf-badge">{project.workspaceEdits?.scene?.objects.length ?? 0} parts</small>
                    <small className="sf-badge">{project.simulationHistory?.length ?? 0} runs</small>
                    {project.simulationHistory?.at(-1) && (
                      <small
                        className="sf-badge"
                        style={{
                          color: project.simulationHistory.at(-1)!.passed ? '#4ade80' : '#fbbf24',
                          borderColor: project.simulationHistory.at(-1)!.passed ? '#166534' : '#92400e',
                        }}
                      >
                        {project.simulationHistory.at(-1)!.passed ? '✓ Pass' : `⚠ ${project.simulationHistory.at(-1)!.collisionCount} contacts`}
                      </small>
                    )}
                  </div>
                  <small style={{ display: 'block', marginTop: 8, color: '#7b90b0', fontSize: 11 }}>
                    Updated {new Date(project.updatedAt || project.createdAt).toLocaleDateString()} · {project.units}
                  </small>

                  <div className="sf-project-actions">
                    <button
                      type="button"
                      className="execute-demo-button"
                      onClick={() => onOpenProject(project.id)}
                    >
                      Open 3D →
                    </button>
                    <button
                      type="button"
                      className="sf-btn-sm"
                      title="Duplicate project"
                      onClick={() => onDuplicateProject(project.id)}
                    >
                      ⧉
                    </button>
                    <button
                      type="button"
                      className="sf-btn-sm"
                      title="Project settings"
                      onClick={() => openProjectSettings(project)}
                    >
                      ⚙
                    </button>
                    {confirmDeleteId === project.id ? (
                      <>
                        <button
                          type="button"
                          className="sf-btn-sm danger"
                          onClick={() => {
                            onDeleteProject(project.id)
                            setConfirmDeleteId(null)
                          }}
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          className="sf-btn-sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="sf-btn-sm danger"
                        title="Delete project"
                        onClick={() => setConfirmDeleteId(project.id)}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="quick-section">
          <h2>Quick Access</h2>

          <div className="quick-grid">
            <div className="quick-card">
              <span>◇</span>
              <h3>3D Modeling</h3>
              <p>Create, transform, and inspect 3D objects.</p>
              <button type="button" className="execute-demo-button" onClick={onOpenWorkspace}>
                Launch Viewport →
              </button>
            </div>

            <div className="quick-card">
              <span>◇</span>
              <h3>Simulation Lab</h3>
              <p>Run real rigid-body physics and playback.</p>
              <button
                type="button"
                className="execute-demo-button"
                onClick={() => onOpenSection('simulation')}
              >
                Open Simulation →
              </button>
            </div>

            <div className="quick-card">
              <span>⌁</span>
              <h3>AI Diagnosis</h3>
              <p>Detect failures and apply verified fixes.</p>
              <button
                type="button"
                className="execute-demo-button"
                onClick={() => onOpenSection('analysis')}
              >
                Open Analysis →
              </button>
            </div>

            <div className="quick-card">
              <span>▣</span>
              <h3>Save Project</h3>
              <p>Persist prototypes locally and to backend DB.</p>
              <button type="button" className="execute-demo-button" onClick={handleQuickSave}>
                Save Now →
              </button>
            </div>

            <div className="quick-card">
              <span>⇧</span>
              <h3>Export Reports</h3>
              <p>PDF reports, JSON, CSV, STL/OBJ/GLB.</p>
              <button
                type="button"
                className="execute-demo-button"
                onClick={() => onOpenSection('report')}
              >
                Open Reports →
              </button>
            </div>

            <div className="quick-card">
              <span>✦</span>
              <h3>AI Copilot</h3>
              <p>Generate prototypes and inspect designs.</p>
              <button
                type="button"
                className="execute-demo-button"
                onClick={() => onOpenSection('copilot')}
              >
                Open Copilot →
              </button>
            </div>
          </div>
        </section>

        <section className="quick-section">
          <div className="section-heading">
            <div>
              <h2>Ready-to-Run Demonstration Scenes</h2>
              <p>Pre-configured 3D physics experiments ready for immediate simulation</p>
            </div>
          </div>

          <div className="quick-grid">
            {demos.map((demo) => (
              <div className="quick-card" key={demo.id}>
                <span>◈</span>
                <h3>{demo.title}</h3>
                <p>{demo.subtitle}</p>
                <div className="sf-badge-row">
                  <small className="sf-badge">{demo.category}</small>
                </div>
                <button
                  type="button"
                  className="execute-demo-button"
                  onClick={() => onLaunchDemo(demo)}
                >
                  Load Demo →
                </button>
              </div>
            ))}
          </div>
        </section>
      </main>

      {editingProject && (
        <div className="sf-modal-backdrop" role="dialog" aria-modal="true" aria-label="Project Settings">
          <form className="sf-modal" onSubmit={handleSaveProjectSettings}>
            <h2>Project Settings</h2>
            <p className="sf-muted">Update metadata and units for {editingProject.name}.</p>
            <div className="sf-form-grid">
              <label className="sf-full">
                Project Name
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </label>
              <label className="sf-full">
                Description
                <textarea
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </label>
              <label>
                Category
                <select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                  {PROJECT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Units
                <select
                  value={editUnits}
                  onChange={(e) => setEditUnits(e.target.value as ProjectUnits)}
                >
                  <option value="mm">Millimetres (mm)</option>
                  <option value="m">Metres (m)</option>
                </select>
              </label>
            </div>
            <div className="sf-actions">
              <button type="button" className="sf-ghost" onClick={() => setEditingProject(null)}>
                Cancel
              </button>
              <button type="submit" className="sf-primary">
                Save Settings
              </button>
            </div>
          </form>
        </div>
      )}

      {settingsOpen && (
        <div className="sf-modal-backdrop" role="dialog" aria-modal="true" aria-label="System Settings">
          <div className="sf-modal">
            <h2>SimuForge System &amp; Backend Status</h2>
            <p className="sf-muted">
              Environment, physics engine, database persistence, and AI provider configuration.
            </p>
            <div className="sf-health-pills">
              <span className={`sf-health-pill ${health ? 'ok' : 'warn'}`}>
                Backend API: {health ? 'Connected' : 'Unreachable (using local storage)'}
              </span>
              {health && (
                <>
                  <span className="sf-health-pill ok">Physics: {health.engine}</span>
                  <span className="sf-health-pill ok">Database: {health.database}</span>
                  <span className={`sf-health-pill ${health.aiConfigured ? 'ok' : 'warn'}`}>
                    AI: {health.aiConfigured ? health.aiProvider : 'Not configured'}
                  </span>
                </>
              )}
            </div>
            {!health?.aiConfigured && (
              <div className="sf-note">
                To enable live LLM responses, configure <code>AI_PROVIDER</code> and{' '}
                <code>OPENAI_API_KEY</code>, <code>ANTHROPIC_API_KEY</code>, or{' '}
                <code>GEMINI_API_KEY</code> in <code>backend/.env</code> and restart the backend.
              </div>
            )}
            <div className="sf-actions">
              <button type="button" className="sf-primary" onClick={() => setSettingsOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Dashboard
