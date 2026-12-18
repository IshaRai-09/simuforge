
import { useState, type FormEvent } from 'react'
import '../App.css'

// Information about the project being configured.
interface Project {
  name: string
  description: string
  category: string
}

// Defines the prototype configuration data.
export interface PrototypeConfiguration {
  modelType: string
  material: string
  length: number
  width: number
  height: number
  jointCount: number
  linkLength: number
  jointAngle: number
}

// Defines the properties received from App.tsx.
interface PrototypeConfigProps {
  project: Project
  onBack: () => void
  onContinue: (configuration: PrototypeConfiguration) => void
}

function PrototypeConfig({
  project,
  onBack,
  onContinue,
}: PrototypeConfigProps) {

  // Determine whether the project belongs to robotics.
  const isRobotics = project.category === 'Robotics'

  // Store the selected prototype type.
  const [modelType, setModelType] = useState(
    isRobotics ? 'Robotic Arm' : 'Mechanical Gear'
  )

  // Store the selected material.
  const [material, setMaterial] = useState('Aluminium')

  // Store the basic physical dimensions in millimetres.
  const [length, setLength] = useState(100)
  const [width, setWidth] = useState(50)
  const [height, setHeight] = useState(50)

  // Store robotic arm parameters.
  const [jointCount, setJointCount] = useState(3)
  const [linkLength, setLinkLength] = useState(100)
  const [jointAngle, setJointAngle] = useState(45)

  // Validate and submit the configuration.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    // Collect all configuration values into one object.
    const configuration: PrototypeConfiguration = {
      modelType,
      material,
      length,
      width,
      height,
      jointCount,
      linkLength,
      jointAngle,
    }

    // Send the configuration back to the main application.
    onContinue(configuration)
  }

  return (
    <main className="main-content">

      {/* Page header and navigation. */}
      <header className="topbar">
        <button
          type="button"
          className="secondary-button"
          onClick={onBack}
        >
          ← Back
        </button>

        <span>Prototype Configuration</span>
      </header>

      {/* Project information. */}
      <section className="welcome-section">
        <div>
          <p className="eyebrow">ENGINEERING WORKSPACE</p>

          <h1>Configure Your Prototype</h1>

          <p className="welcome-description">
            Define the initial parameters for your engineering model.
          </p>
        </div>
      </section>

      {/* Display the project being configured. */}
      <section className="projects-section">
        <h2>Project Information</h2>

        <div className="quick-card">
          <h3>{project.name}</h3>
          <p>{project.description || 'No description provided.'}</p>
          <small>Category: {project.category}</small>
        </div>
      </section>

      {/* Engineering configuration form. */}
      <section className="projects-section">
        <h2>Model Parameters</h2>

        <form onSubmit={handleSubmit}>

          {/* Select the type of engineering model. */}
          <div className="auth-field">
            <label htmlFor="modelType">Prototype Type</label>

            <select
              id="modelType"
              value={modelType}
              onChange={(event) => setModelType(event.target.value)}
            >
              {isRobotics ? (
                <>
                  <option>Robotic Arm</option>
                  <option>Mobile Robot</option>
                  <option>Robot Gripper</option>
                </>
              ) : (
                <>
                  <option>Mechanical Gear</option>
                  <option>Beam</option>
                  <option>Shaft</option>
                  <option>Mechanical Assembly</option>
                </>
              )}
            </select>
          </div>

          {/* Select the material of the prototype. */}
          <div className="auth-field">
            <label htmlFor="material">Material</label>

            <select
              id="material"
              value={material}
              onChange={(event) => setMaterial(event.target.value)}
            >
              <option>Aluminium</option>
              <option>Steel</option>
              <option>Stainless Steel</option>
              <option>Titanium</option>
              <option>Plastic</option>
              <option>Carbon Fibre</option>
            </select>
          </div>

          {/* Configure general physical dimensions. */}
          <h3>Physical Dimensions (mm)</h3>

          <div className="auth-field">
            <label htmlFor="length">Length</label>

            <input
              id="length"
              type="number"
              min="1"
              value={length}
              onChange={(event) => setLength(Number(event.target.value))}
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="width">Width</label>

            <input
              id="width"
              type="number"
              min="1"
              value={width}
              onChange={(event) => setWidth(Number(event.target.value))}
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="height">Height</label>

            <input
              id="height"
              type="number"
              min="1"
              value={height}
              onChange={(event) => setHeight(Number(event.target.value))}
              required
            />
          </div>

          {/* Display additional parameters for robotic prototypes. */}
          {isRobotics && (
            <>
              <h3>Robotic Parameters</h3>

              <div className="auth-field">
                <label htmlFor="jointCount">Number of Joints</label>

                <input
                  id="jointCount"
                  type="number"
                  min="1"
                  max="12"
                  value={jointCount}
                  onChange={(event) =>
                    setJointCount(Number(event.target.value))
                  }
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="linkLength">Link Length (mm)</label>

                <input
                  id="linkLength"
                  type="number"
                  min="1"
                  value={linkLength}
                  onChange={(event) =>
                    setLinkLength(Number(event.target.value))
                  }
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="jointAngle">Joint Angle (degrees)</label>

                <input
                  id="jointAngle"
                  type="number"
                  min="-180"
                  max="180"
                  value={jointAngle}
                  onChange={(event) =>
                    setJointAngle(Number(event.target.value))
                  }
                  required
                />
              </div>
            </>
          )}

          {/* Submit the configuration to App.tsx. */}
          <button type="submit" className="primary-button">
            Continue to 3D Workspace →
          </button>

        </form>
      </section>

    </main>
  )
}

export default PrototypeConfig
