
import { useState, type FormEvent } from 'react'
import '../App.css'

// Defines the information required to create a project.
interface CreateProjectProps {
  onBack: () => void
  onCreateProject: (project: {
    name: string
    description: string
    category: string
  }) => void
}

function CreateProject({
  onBack,
  onCreateProject,
}: CreateProjectProps) {

  // Stores the values entered in the project form.
  const [projectName, setProjectName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('Mechanical Engineering')

  // Handles form submission.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    // Passes the project details back to App.tsx.
    onCreateProject({
      name: projectName.trim(),
      description: description.trim(),
      category,
    })
  }

  return (
    <main className="main-content">

      {/* Header with a way to return to the dashboard. */}
      <header className="topbar">
        <button type="button" onClick={onBack} className="secondary-button">
          ← Back to Dashboard
        </button>
        <span>New Project</span>
      </header>

      {/* Project creation heading. */}
      <section className="welcome-section">
        <div>
          <p className="eyebrow">PROJECT SETUP</p>
          <h1>Create New Project</h1>
          <p className="welcome-description">
            Start building your next virtual prototype.
          </p>
        </div>
      </section>

      {/* Project information form. */}
      <section className="projects-section">
        <form onSubmit={handleSubmit}>

          <div className="auth-field">
            <label htmlFor="projectName">Project Name</label>
            <input
              id="projectName"
              type="text"
              placeholder="e.g. Smart Robotic Arm"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="description">Project Description</label>
            <textarea
              id="description"
              placeholder="Describe what you want to build..."
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={4}
            />
          </div>

          <div className="auth-field">
            <label htmlFor="category">Engineering Category</label>
            <select
              id="category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option>Mechanical Engineering</option>
              <option>Electrical Engineering</option>
              <option>Electronics Engineering</option>
              <option>Civil Engineering</option>
              <option>Robotics</option>
              <option>Other</option>
            </select>
          </div>

          {/* Submits the project details to the main application. */}
          <button type="submit" className="primary-button">
            Create Project →
          </button>

        </form>
      </section>
    </main>
  )
}

export default CreateProject
