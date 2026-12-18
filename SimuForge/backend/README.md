# SimuForge API (development scaffold)

Run from the `backend` directory:

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

API endpoints: `/api/health`, `/api/projects`, `/api/projects/{id}`, `/api/analysis`, `/api/simulations`.

The API uses a JSON-file project store and heuristic analysis/simulation summaries. It is **not** a MuJoCo, FEM, CFD, or certified engineering solver. The richer local frontend simulation is also simplified. Keep these limitations clear when interpreting results.
