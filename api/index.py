"""Vercel Python Serverless ASGI entrypoint for PCCM Patient Journey Platform."""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("PCCM_DB_PATH", "/tmp/pccm_journey.db")
os.environ.setdefault("COOKIE_SECURE", "1")
os.environ.setdefault("DEMO_MODE", "1")
os.environ.setdefault("STATELESS_SESSION", "1")

from main import app, init_db  # noqa: E402

init_db()
