# SimuForge — AI-Powered Virtual Prototyping & Physics Simulation

SimuForge is a full-stack virtual prototyping and engineering simulation platform combining a React/Three.js 3D CAD workspace, a FastAPI backend with real MuJoCo / PyBullet rigid-body physics, LLM-powered engineering copilot & prototype generation, failure diagnosis with verified Apply-Fix loops, and PDF/CAD engineering reports.

## Architecture

- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Zustand, Three.js / React Three Fiber (`@react-three/fiber`, `@react-three/drei`).
- **Backend (`backend/`)**: FastAPI, Pydantic, MuJoCo (`mujoco>=3.0.0`) / optional PyBullet rigid-body physics, ReportLab PDF generation, SQLite / PostgreSQL / JSON persistence, and OpenAI / Anthropic / Gemini LLM integration.

## Setup & Running Locally

### 1. Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
# Edit .env to configure AI_PROVIDER + API key and optional DATABASE_URL
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to `http://127.0.0.1:8000`.

## Environment Variables (`backend/.env`)

- `DATABASE_URL`: Leave empty for `backend/data/projects.json`, or set `sqlite:///data/simuforge.db` or `postgresql://user:pass@host:5432/simuforge`.
- `AI_PROVIDER`: `openai` | `anthropic` | `gemini`
- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY`: Required for live LLM responses in Copilot, AI Prototype Wizard, and AI Diagnosis Explanations.

## Testing

```powershell
# Backend
backend\.venv\Scripts\pytest.exe backend\tests -v

# Frontend
cd frontend
npx tsc -b
npm run lint
npm run build
```

## Engineering Caveats

- Rigid-body physics uses MuJoCo (or PyBullet when installed) for dynamics, contacts, gravity, and articulated joints; it does not perform FEA, CFD, thermal, or safety certification.
- STL/OBJ/GLB exports use scene mesh approximations.
