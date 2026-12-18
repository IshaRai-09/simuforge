from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from . import config

try:
    import psycopg
except ImportError:  # pragma: no cover - optional dependency
    psycopg = None


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ensure_data_dir() -> None:
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)


def _sqlite_path() -> str:
    url = config.DATABASE_URL
    if url.startswith("sqlite:///"):
        path = url.replace("sqlite:///", "", 1)
        return path if path.startswith("/") or ":" in path[:3] else str(config.ROOT / path)
    _ensure_data_dir()
    return str(config.DATA_DIR / "simuforge.db")


SQLITE_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    account_type TEXT NOT NULL DEFAULT 'personal',
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_id TEXT PRIMARY KEY,
    user_id TEXT,
    is_guest INTEGER NOT NULL DEFAULT 0,
    ip_address TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS guest_usage (
    guest_key TEXT PRIMARY KEY,
    ai_generations INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    owner_id TEXT,
    name TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Robotics',
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT '',
    payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scene_graphs (
    project_id TEXT PRIMARY KEY,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS environments (
    project_id TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS simulation_runs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    engine TEXT NOT NULL,
    passed INTEGER NOT NULL DEFAULT 0,
    collision_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_analyses (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exports (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    format TEXT NOT NULL,
    created_at TEXT NOT NULL,
    metadata TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS baselines (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    payload TEXT NOT NULL
);
"""

PG_SCHEMA = [
    """CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
        account_type TEXT NOT NULL DEFAULT 'personal', password_hash TEXT NOT NULL, created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS sessions (
        token_id TEXT PRIMARY KEY, user_id TEXT, is_guest BOOLEAN NOT NULL DEFAULT FALSE,
        ip_address TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, expires_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS guest_usage (
        guest_key TEXT PRIMARY KEY, ai_generations INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, owner_id TEXT, name TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Robotics', status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '', payload JSONB NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS scene_graphs (
        project_id TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL, payload JSONB NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS environments (
        project_id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, payload JSONB NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS simulation_runs (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL, kind TEXT NOT NULL, engine TEXT NOT NULL,
        passed BOOLEAN NOT NULL DEFAULT FALSE, collision_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, payload JSONB NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS ai_analyses (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL, created_at TEXT NOT NULL, payload JSONB NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS exports (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL, format TEXT NOT NULL,
        created_at TEXT NOT NULL, metadata JSONB NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS baselines (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL, category TEXT NOT NULL,
        name TEXT NOT NULL, created_at TEXT NOT NULL, payload JSONB NOT NULL
    )""",
]


def _migrate_sqlite_columns(conn: sqlite3.Connection) -> None:
    cols = {row[1] for row in conn.execute("PRAGMA table_info(projects)").fetchall()}
    needed = {
        "owner_id": "TEXT",
        "name": "TEXT NOT NULL DEFAULT ''",
        "category": "TEXT NOT NULL DEFAULT 'Robotics'",
        "status": "TEXT NOT NULL DEFAULT 'draft'",
        "created_at": "TEXT NOT NULL DEFAULT ''",
        "updated_at": "TEXT NOT NULL DEFAULT ''",
    }
    for col, col_def in needed.items():
        if col not in cols:
            conn.execute(f"ALTER TABLE projects ADD COLUMN {col} {col_def}")


def _seed_from_legacy_json(conn: sqlite3.Connection) -> None:
    if config.DATABASE_URL.startswith("sqlite:///"):
        return
    if not config.PROJECT_FILE.exists():
        return
    count = conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
    if count > 0:
        return
    try:
        raw = json.loads(config.PROJECT_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return
    if not isinstance(raw, dict):
        return
    for pid, payload in raw.items():
        if isinstance(payload, dict):
            _upsert_project_sqlite(conn, pid, payload, owner_id=payload.get("ownerId"))


def _sqlite_connect() -> sqlite3.Connection:
    _ensure_data_dir()
    conn = sqlite3.connect(_sqlite_path())
    conn.row_factory = sqlite3.Row
    conn.executescript(SQLITE_SCHEMA)
    _migrate_sqlite_columns(conn)
    _seed_from_legacy_json(conn)
    conn.commit()
    return conn


def _pg_connect():
    if psycopg is None:
        raise RuntimeError("psycopg is not installed. pip install psycopg[binary]")
    conn = psycopg.connect(config.DATABASE_URL)
    with conn.cursor() as cur:
        for stmt in PG_SCHEMA:
            cur.execute(stmt)
    conn.commit()
    return conn


def _upsert_project_sqlite(
    conn: sqlite3.Connection,
    project_id: str,
    payload: dict[str, Any],
    owner_id: str | None = None,
) -> None:
    now = _now_iso()
    effective_owner = owner_id if owner_id is not None else payload.get("ownerId")
    stored = {**payload, "id": project_id}
    if effective_owner is not None:
        stored["ownerId"] = effective_owner
    conn.execute(
        """
        INSERT INTO projects (id, owner_id, name, category, status, created_at, updated_at, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            owner_id = COALESCE(excluded.owner_id, projects.owner_id),
            name = excluded.name,
            category = excluded.category,
            status = excluded.status,
            updated_at = excluded.updated_at,
            payload = excluded.payload
        """,
        (
            project_id,
            effective_owner,
            str(stored.get("name", "")),
            str(stored.get("category", "Robotics")),
            str(stored.get("status", "draft")),
            str(stored.get("createdAt", now)),
            str(stored.get("updatedAt", now)),
            json.dumps(stored),
        ),
    )
    scene = (stored.get("workspaceEdits") or {}).get("scene")
    if isinstance(scene, dict):
        conn.execute(
            """
            INSERT INTO scene_graphs (project_id, version, updated_at, payload)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(project_id) DO UPDATE SET
                version = scene_graphs.version + 1,
                updated_at = excluded.updated_at,
                payload = excluded.payload
            """,
            (project_id, len(stored.get("versions") or []) + 1, now, json.dumps(scene)),
        )
    env = stored.get("environment") or (stored.get("workspaceEdits") or {}).get("environment")
    if isinstance(env, dict):
        conn.execute(
            """
            INSERT INTO environments (project_id, updated_at, payload)
            VALUES (?, ?, ?)
            ON CONFLICT(project_id) DO UPDATE SET
                updated_at = excluded.updated_at,
                payload = excluded.payload
            """,
            (project_id, now, json.dumps(env)),
        )
    for sim in (stored.get("simulationHistory") or [])[-5:]:
        if isinstance(sim, dict) and sim.get("id"):
            conn.execute(
                """
                INSERT OR IGNORE INTO simulation_runs
                    (id, project_id, kind, engine, passed, collision_count, created_at, payload)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(sim["id"]),
                    project_id,
                    str(sim.get("kind", "gravity-drop")),
                    str(sim.get("engine", "MuJoCo")),
                    1 if sim.get("passed") else 0,
                    int(sim.get("collisionCount", 0)),
                    str(sim.get("createdAt", now)),
                    json.dumps(sim),
                ),
            )


def load_projects(owner_id: str | None = None) -> dict[str, dict[str, Any]]:
    backend = config.database_backend()
    if backend == "postgresql":
        conn = _pg_connect()
        try:
            with conn.cursor() as cur:
                if owner_id:
                    cur.execute(
                        "SELECT id, payload FROM projects WHERE owner_id = %s OR owner_id IS NULL",
                        (owner_id,),
                    )
                else:
                    cur.execute("SELECT id, payload FROM projects WHERE owner_id IS NULL")
                rows = cur.fetchall()
            return {row[0]: row[1] for row in rows}
        finally:
            conn.close()

    conn = _sqlite_connect()
    try:
        if owner_id:
            rows = conn.execute(
                "SELECT id, payload FROM projects WHERE owner_id = ? OR owner_id IS NULL",
                (owner_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT id, payload FROM projects WHERE owner_id IS NULL").fetchall()
        return {row["id"]: json.loads(row["payload"]) for row in rows}
    finally:
        conn.close()


def get_project_by_id(project_id: str) -> tuple[dict[str, Any] | None, str | None]:
    backend = config.database_backend()
    if backend == "postgresql":
        conn = _pg_connect()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT payload, owner_id FROM projects WHERE id = %s", (project_id,))
                row = cur.fetchone()
            return (row[0], row[1]) if row else (None, None)
        finally:
            conn.close()

    conn = _sqlite_connect()
    try:
        row = conn.execute(
            "SELECT payload, owner_id FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not row:
            return None, None
        return json.loads(row["payload"]), row["owner_id"]
    finally:
        conn.close()


def upsert_project(project_id: str, payload: dict[str, Any], owner_id: str | None = None) -> dict[str, Any]:
    now = _now_iso()
    stored = {**payload, "id": project_id}
    if owner_id is not None:
        stored["ownerId"] = owner_id
    backend = config.database_backend()
    if backend == "postgresql":
        conn = _pg_connect()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO projects (id, owner_id, name, category, status, created_at, updated_at, payload)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT(id) DO UPDATE SET
                        owner_id = COALESCE(EXCLUDED.owner_id, projects.owner_id),
                        name = EXCLUDED.name,
                        category = EXCLUDED.category,
                        status = EXCLUDED.status,
                        updated_at = EXCLUDED.updated_at,
                        payload = EXCLUDED.payload
                    """,
                    (
                        project_id,
                        owner_id,
                        str(stored.get("name", "")),
                        str(stored.get("category", "Robotics")),
                        str(stored.get("status", "draft")),
                        str(stored.get("createdAt", now)),
                        str(stored.get("updatedAt", now)),
                        json.dumps(stored),
                    ),
                )
            conn.commit()
            return stored
        finally:
            conn.close()

    conn = _sqlite_connect()
    try:
        _upsert_project_sqlite(conn, project_id, stored, owner_id=owner_id)
        conn.commit()
        return stored
    finally:
        conn.close()


def delete_project_record(project_id: str) -> None:
    backend = config.database_backend()
    if backend == "postgresql":
        conn = _pg_connect()
        try:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM projects WHERE id = %s", (project_id,))
                cur.execute("DELETE FROM scene_graphs WHERE project_id = %s", (project_id,))
                cur.execute("DELETE FROM environments WHERE project_id = %s", (project_id,))
            conn.commit()
        finally:
            conn.close()
        return

    conn = _sqlite_connect()
    try:
        conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        conn.execute("DELETE FROM scene_graphs WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM environments WHERE project_id = ?", (project_id,))
        conn.commit()
    finally:
        conn.close()


def save_projects(projects: dict[str, dict[str, Any]]) -> None:
    backend = config.database_backend()
    if backend == "postgresql":
        conn = _pg_connect()
        try:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM projects")
                for pid, payload in projects.items():
                    cur.execute(
                        "INSERT INTO projects (id, owner_id, name, category, status, created_at, updated_at, payload) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                        (
                            pid,
                            payload.get("ownerId"),
                            str(payload.get("name", "")),
                            str(payload.get("category", "Robotics")),
                            str(payload.get("status", "draft")),
                            str(payload.get("createdAt", _now_iso())),
                            str(payload.get("updatedAt", _now_iso())),
                            json.dumps(payload),
                        ),
                    )
            conn.commit()
        finally:
            conn.close()
        return

    conn = _sqlite_connect()
    try:
        conn.execute("DELETE FROM projects")
        for pid, payload in projects.items():
            _upsert_project_sqlite(conn, pid, payload, owner_id=payload.get("ownerId"))
        conn.commit()
    finally:
        conn.close()


# --- User & Session & Guest Usage Helpers ---

def create_user(email: str, name: str, account_type: str, password_hash: str) -> dict[str, Any]:
    user_id = f"usr_{uuid4().hex[:12]}"
    created_at = _now_iso()
    norm_email = email.strip().lower()
    conn = _sqlite_connect()
    try:
        conn.execute(
            "INSERT INTO users (id, email, name, account_type, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (user_id, norm_email, name.strip(), account_type, password_hash, created_at),
        )
        conn.commit()
        return {
            "id": user_id,
            "email": norm_email,
            "name": name.strip(),
            "accountType": account_type,
            "createdAt": created_at,
        }
    finally:
        conn.close()


def get_user_by_email(email: str) -> dict[str, Any] | None:
    conn = _sqlite_connect()
    try:
        row = conn.execute(
            "SELECT id, email, name, account_type, password_hash, created_at FROM users WHERE email = ?",
            (email.strip().lower(),),
        ).fetchone()
        if not row:
            return None
        return {
            "id": row["id"],
            "email": row["email"],
            "name": row["name"],
            "accountType": row["account_type"],
            "passwordHash": row["password_hash"],
            "createdAt": row["created_at"],
        }
    finally:
        conn.close()


def get_user_by_id(user_id: str) -> dict[str, Any] | None:
    conn = _sqlite_connect()
    try:
        row = conn.execute(
            "SELECT id, email, name, account_type, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if not row:
            return None
        return {
            "id": row["id"],
            "email": row["email"],
            "name": row["name"],
            "accountType": row["account_type"],
            "createdAt": row["created_at"],
        }
    finally:
        conn.close()


def create_session_record(token_id: str, user_id: str | None, is_guest: bool, ip_address: str, expires_at: str) -> None:
    conn = _sqlite_connect()
    try:
        conn.execute(
            "INSERT OR REPLACE INTO sessions (token_id, user_id, is_guest, ip_address, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
            (token_id, user_id, 1 if is_guest else 0, ip_address, _now_iso(), expires_at),
        )
        conn.commit()
    finally:
        conn.close()


def is_session_active(token_id: str) -> bool:
    conn = _sqlite_connect()
    try:
        row = conn.execute("SELECT token_id FROM sessions WHERE token_id = ?", (token_id,)).fetchone()
        return row is not None
    finally:
        conn.close()


def delete_session_record(token_id: str) -> None:
    conn = _sqlite_connect()
    try:
        conn.execute("DELETE FROM sessions WHERE token_id = ?", (token_id,))
        conn.commit()
    finally:
        conn.close()


def get_guest_generations(guest_keys: list[str]) -> int:
    if not guest_keys:
        return 0
    conn = _sqlite_connect()
    try:
        placeholders = ",".join("?" for _ in guest_keys)
        row = conn.execute(
            f"SELECT COALESCE(MAX(ai_generations), 0) AS cnt FROM guest_usage WHERE guest_key IN ({placeholders})",
            guest_keys,
        ).fetchone()
        return int(row["cnt"]) if row else 0
    finally:
        conn.close()


def increment_guest_generations(guest_keys: list[str]) -> int:
    if not guest_keys:
        return 0
    now = _now_iso()
    conn = _sqlite_connect()
    try:
        current = get_guest_generations(guest_keys)
        new_count = current + 1
        for key in guest_keys:
            conn.execute(
                """
                INSERT INTO guest_usage (guest_key, ai_generations, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(guest_key) DO UPDATE SET
                    ai_generations = MAX(guest_usage.ai_generations + 1, ?),
                    updated_at = excluded.updated_at
                """,
                (key, new_count, now, new_count),
            )
        conn.commit()
        return new_count
    finally:
        conn.close()


# --- AI Analysis, Export & Baseline Persistence ---

def save_ai_analysis(project_id: str, analysis_payload: dict[str, Any]) -> str:
    aid = f"ai_{uuid4().hex[:12]}"
    conn = _sqlite_connect()
    try:
        conn.execute(
            "INSERT INTO ai_analyses (id, project_id, created_at, payload) VALUES (?, ?, ?, ?)",
            (aid, project_id, _now_iso(), json.dumps(analysis_payload)),
        )
        conn.commit()
        return aid
    finally:
        conn.close()


def record_export(project_id: str, fmt: str, metadata: dict[str, Any]) -> str:
    eid = f"exp_{uuid4().hex[:12]}"
    conn = _sqlite_connect()
    try:
        conn.execute(
            "INSERT INTO exports (id, project_id, format, created_at, metadata) VALUES (?, ?, ?, ?, ?)",
            (eid, project_id, fmt, _now_iso(), json.dumps(metadata)),
        )
        conn.commit()
        return eid
    finally:
        conn.close()


def save_baseline(project_id: str, category: str, name: str, payload: dict[str, Any]) -> dict[str, Any]:
    bid = f"base_{uuid4().hex[:12]}"
    created_at = _now_iso()
    conn = _sqlite_connect()
    try:
        conn.execute(
            "INSERT INTO baselines (id, project_id, category, name, created_at, payload) VALUES (?, ?, ?, ?, ?, ?)",
            (bid, project_id, category, name, created_at, json.dumps(payload)),
        )
        conn.commit()
        return {
            "id": bid,
            "projectId": project_id,
            "category": category,
            "name": name,
            "createdAt": created_at,
            "payload": payload,
        }
    finally:
        conn.close()


def list_baselines(category: str | None = None, limit: int = 10) -> list[dict[str, Any]]:
    conn = _sqlite_connect()
    try:
        if category:
            rows = conn.execute(
                "SELECT id, project_id, category, name, created_at, payload FROM baselines WHERE category = ? ORDER BY created_at DESC LIMIT ?",
                (category, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, project_id, category, name, created_at, payload FROM baselines ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "projectId": r["project_id"],
                "category": r["category"],
                "name": r["name"],
                "createdAt": r["created_at"],
                "payload": json.loads(r["payload"]),
            }
            for r in rows
        ]
    finally:
        conn.close()
