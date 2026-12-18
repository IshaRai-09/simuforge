from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
load_dotenv(ROOT.parent / ".env")


def _csv(name: str, default: str) -> list[str]:
    raw = os.getenv(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


DATA_DIR = Path(os.getenv("SIMUFORGE_DATA_DIR", ROOT / "data"))
PROJECT_FILE = DATA_DIR / "projects.json"
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
JWT_SECRET_ENV = os.getenv("SIMUFORGE_JWT_SECRET", "").strip()

CORS_ORIGINS = _csv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")

AI_PROVIDER = os.getenv("AI_PROVIDER", "openai").strip().lower()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "").strip()
ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-4-20250514").strip()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()


def ai_configured() -> bool:
    if AI_PROVIDER == "anthropic":
        return bool(ANTHROPIC_API_KEY)
    if AI_PROVIDER == "gemini":
        return bool(GEMINI_API_KEY)
    return bool(OPENAI_API_KEY)


def database_backend() -> str:
    url = DATABASE_URL.lower()
    if url.startswith("postgres"):
        return "postgresql"
    if url.startswith("sqlite"):
        return "sqlite"
    return "sqlite"
