# SimuForge — Deep Repository Audit & Execution Plan

**Audit Date:** 2026-12-16
**Workspace:** `Y:\Development\Projects\SimuForge\SimuForge`

---

## 1. Baseline Health Check

| Check | Command | Result |
|---|---|---|
| Backend Tests | `backend\.venv\Scripts\pytest.exe tests -v` | **14/14 passed** (5.46s) |
| Frontend Typecheck & Build | `npm run build` (`tsc -b && vite build`) | **Passed** (0 errors, 23.00s) |
| Frontend Linter | `npm run lint` (`eslint .`) | **Passed** (0 errors) |
| Physics Engine Installed | `mujoco` (Python 3.12.4 venv) | **MuJoCo available** (PyBullet optional/not installed on Win py3.12) |

---

## 2. Feature Audit: Working vs. Partial vs. Broken vs. Missing

### Working
- FastAPI backend (`app/main.py`) with CORS, health check, project CRUD endpoints, MuJoCo physics simulation (`app/simulation/mujoco_engine.py`), ReportLab PDF generation (`app/reports/pdf.py`), and basic AI provider wrapper (`app/ai/provider.py`).
- React 19 + Vite + Zustand + Three.js/R3F frontend with Dashboard, ProjectWizard, Workspace3D, EnvironmentLab, SimulationLab, AnalysisLab, ReportLab, CopilotLab.
- Basic undo/redo (`past`/`future` in `useWorkspaceStore.ts`) and Q/W/E/R + Delete shortcuts in `Workspace3D.tsx`.
- Apply-Fix verification loop (`POST /api/analysis/apply-fix`) with before/after comparison.

### Partial / Broken
1. **3D Simulation Rendering Bug (`SimulationPlayback3D.tsx`):**
   - `ObjectView` only renders `vehicle`, `sphere`, `cylinder`/`shaft`, `cone`, `torus`, and falls back to `<boxGeometry>` for **everything else**.
   - **Root Cause:** `robotic-arm` falls through to `<boxGeometry>` (ignoring `RoboticArmModel` and `frame.bodies[i].jointAngles`), `gear` renders as a box, `beam` renders as a solid box, `capsule` renders as a box, `plane` renders as a box, and `shaft` omits bearing collars.
2. **Editor Geometry Gaps (`SceneObjectMesh.tsx`):**
   - `renderPrimitiveGeometry()` returns `null` for `capsule` and `plane` (they render invisible in the 3D editor!).
3. **Scene State Sync & Project Switching (`App.tsx` & `useWorkspaceStore.ts`):**
   - `useWorkspaceStore` is a global singleton; `currentEdits()` checks `storeEdits.scene?.objects?.length` before `getScene(selected)`, which can leak objects from a previously opened project into a newly selected or newly created project if `Workspace3D` hasn't re-initialized yet.
   - `SceneObject` lacks `parentId`/grouping hierarchy and live-editable physics properties (`massKg`, `friction`, `restitution`) in the inspector.
4. **Fake 3D Mesh Export (`frontend/src/services/export.ts`):**
   - `exportSceneMesh()` constructs `new THREE.BoxGeometry(0.4, 0.4, 0.4)` for every object instead of building actual geometry for spheres, cylinders, cones, tori, gears, I-beams, capsules, robotic arms, and vehicles.
5. **Authentication & Security (`AuthModal.tsx`, `backend/app/main.py`, `backend/app/db.py`):**
   - `AuthModal.tsx` is a non-functional stub (`"Secure authentication will be connected next."`) and is not wired into `App.tsx`.
   - Zero backend auth routes, no password hashing, no JWT/session tokens, no route guards, no user-scoped projects.
   - No backend-enforced Guest/Demo limit of 2 AI prototype generations.
6. **Database Schema (`backend/app/db.py`):**
   - Only a single `projects (id, payload)` table exists; lacks relational tables for `users`, `projects`, `scene_graphs`, `environments`, `simulation_runs`, `ai_analyses`, `exports`, `baselines`, and `guest_usage`.
7. **Environment Lab & Physics Scenarios (`EnvironmentLab.tsx`, `mujoco_engine.py`):**
   - Missing `factory`, `road`, `obstacle-course` presets.
   - Missing conveyor surface velocity, rolling object, wheeled vehicle navigation, obstacle avoidance, and distance/raycast sensors in MuJoCo simulation.
8. **AI Service (`backend/app/ai/provider.py`, `CopilotLab.tsx`, `AnalysisLab.tsx`, `ProjectWizard.tsx`):**
   - No unified `ai_service` with schema validation, retries, rate limiting, token logging, and offline fallback.
   - Prototype wizard returns only flat `PrototypeConfiguration`, not full multi-part scenes + environment + sensors + controllers, and has no iterative refinement diff preview.
   - Copilot lacks direct state-mutating action proposals with confirmation gates.
   - Analysis lacks retrieval-based regression baselines and batch-apply optimization.
9. **Workstation UI Layout:**
   - Currently fragmented across separate full-screen pages instead of a unified 4-zone engineering workstation (Hierarchy & Tools | 3D Viewport | Properties & Copilot | Simulation Timeline & Telemetry) with Dark/Light themes.

---

## 3. Phased Execution Plan

- **Phase 1 — Architecture, Auth & Persistent Database:**
  - Relational SQLite/PostgreSQL schema (`users`, `projects`, `scene_graphs`, `environments`, `simulation_runs`, `ai_analyses`, `exports`, `baselines`, `guest_usage`).
  - PBKDF2/bcrypt password hashing, HMAC-SHA256 JWT tokens, `/api/auth/*` endpoints, guest token/IP tracking with strict **2 AI prototype generation** limit.
  - Wire `AuthModal` & user session state into `App.tsx` and `Dashboard.tsx` (with sort by modified/created/name, health badges, last simulation summary).
- **Phase 2 — 3D Workspace, Scene Graph & Undo/Redo:**
  - Fix `SceneObjectMesh.tsx` (`capsule`, `plane`), add shared geometry builder (`src/scene/geometryBuilders.ts`) used by Editor, Playback, and 3D Exporter.
  - Fix `App.tsx` + `useWorkspaceStore.ts` project-switch state isolation, add Group/Ungroup (`parentId`), Align, Duplicate (`Ctrl+D`), Focus (`F`), Ortho/Perspective toggle, physics properties (`massKg`, `friction`, `restitution`, `density`) in `PropertiesInspector.tsx`, and 50-state Undo/Redo capturing objects + environment.
- **Phase 3 — Environment Lab, Physics Engine & Synchronized Playback:**
  - Add `factory`, `road`, `obstacle-course` presets + collision boundaries + conveyor surface velocity.
  - Expand `mujoco_engine.py` to support all 7 scenarios (`gravity-drop`, `collision-check`, `rolling`, `joint-sweep`, `vehicle-navigation`, `obstacle-avoidance`, `conveyor`), raycast distance sensors, stability score, and task pass/fail.
  - Fix `SimulationPlayback3D.tsx` to render **every** object type 1:1 (including articulated `RoboticArmModel` driven by `jointAngles`, `gear`, `beam`, `capsule`, `plane`, `shaft`, `vehicle`), sensor rays, and collision/failure highlights.
- **Phase 4 — Centralized AI Service:**
  - Build `backend/app/ai/service.py` with Pydantic schema validation, retries, rate limiting, token logging, and deterministic offline fallback.
  - Upgrade Prototype Generator (full scene + environment + sensors + controllers + iterative refinement with diff preview), Context-Aware Copilot (direct state-mutating actions with confirmation), Evidence-Based Analysis (structured findings + batch-apply + regression baselines).
- **Phase 5 — Exports, Reports & Workstation UI:**
  - Fix `exportSceneMesh()` to export real geometries (STL/OBJ/GLB), add telemetry CSV/JSON & controller code exports, enrich ReportLab PDF with BOM, environment, before/after comparison, and limitations.
  - Add 4-zone workstation layout with collapsible panels & Dark/Light theme toggle.
- **Phase 6 — Automated & End-to-End Verification:**
  - Backend pytest suite covering auth, guest 2-gen limit, DB persistence, 1:1 scene-to-physics parity, all 7 scenarios, AI schema validation.
  - Frontend Vitest suite + `tsc --noEmit` + `eslint` + `npm run build`.
  - Full E2E Browser verification via Antigravity Browser Agent.
