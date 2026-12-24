#!/usr/bin/env python3
"""
PCCM 患者全周期生命旅程共创平台 — 统一双模持久化数据库适配层
- 线上云端模式：自动识别 Vercel Marketplace（Neon / Prisma Postgres / Supabase）或手动注入的
  Postgres 连接串（DATABASE_URL_POOLED / POSTGRES_PRISMA_URL / POSTGRES_URL / DATABASE_URL / PCCM_DATABASE_URL），
  实现电脑端与手机端多设备永久实时同步。
- 本地开发模式：未配置 Postgres 连接串时，100% 自动回退至本地 SQLite 文件，零破坏现有开发体验。
"""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path
from typing import Any, Iterable, Iterator, Optional, Sequence

try:
    import psycopg
except ImportError:  # 本地仅用 SQLite 时允许未安装 psycopg
    psycopg = None  # type: ignore[assignment]

_DEFAULT_SQLITE_DB = (
    "/tmp/pccm_journey.db"
    if os.environ.get("VERCEL")
    else str(Path(__file__).parent / "pccm_journey.db")
)
DB_PATH = Path(os.environ.get("PCCM_DB_PATH", _DEFAULT_SQLITE_DB))

_PG_ENV_KEYS = (
    "PCCM_DATABASE_URL",
    "DATABASE_URL_POOLED",
    "POSTGRES_PRISMA_URL",
    "POSTGRES_URL",
    "DATABASE_URL",
)


def get_postgres_url() -> str:
    for key in _PG_ENV_KEYS:
        val = os.environ.get(key, "").strip()
        if val.startswith("postgres://"):
            return "postgresql://" + val[len("postgres://") :]
        if val.startswith("postgresql://"):
            return val
    return ""


def is_postgres_enabled() -> bool:
    return bool(get_postgres_url())


def get_storage_mode() -> str:
    return "postgres" if is_postgres_enabled() else "sqlite"


def _convert_qmark_sql_to_pyformat(sql: str) -> str:
    """将 SQLite 的 ? 占位符安全转换为 psycopg 的 %s（跳过单引号字符串字面量，并转义字面 %）。"""
    out: list[str] = []
    in_single = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'":
            out.append(ch)
            if in_single and i + 1 < n and sql[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_single = not in_single
        elif ch == "?" and not in_single:
            out.append("%s")
        elif ch == "%":
            out.append("%%")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


class HybridRow:
    """100% 兼容 sqlite3.Row：同时支持下标 row[0]、列名 row['id']、dict(row) 与 row.get()。"""

    def __init__(self, columns: Sequence[str], values: Sequence[Any]) -> None:
        self._columns = tuple(columns)
        self._values = tuple(values)
        self._map = {col: val for col, val in zip(self._columns, self._values)}

    def keys(self) -> tuple[str, ...]:
        return self._columns

    def get(self, key: str, default: Any = None) -> Any:
        return self._map.get(key, default)

    def __getitem__(self, key: int | str) -> Any:
        if isinstance(key, int):
            return self._values[key]
        return self._map[key]

    def __contains__(self, key: object) -> bool:
        return key in self._map

    def __len__(self) -> int:
        return len(self._values)

    def __iter__(self) -> Iterator[Any]:
        return iter(self._values)

    def __repr__(self) -> str:
        return f"HybridRow({self._map!r})"


class CompatCursor:
    def __init__(self, raw_cursor: Any, is_pg: bool) -> None:
        self._cur = raw_cursor
        self._is_pg = is_pg

    def _wrap_row(self, row: Any) -> Any:
        if row is None or not self._is_pg:
            return row
        cols = [d.name for d in (self._cur.description or ())]
        return HybridRow(cols, row)

    def fetchone(self) -> Any:
        row = self._cur.fetchone()
        return self._wrap_row(row)

    def fetchall(self) -> list[Any]:
        rows = self._cur.fetchall()
        if not self._is_pg:
            return rows
        cols = [d.name for d in (self._cur.description or ())]
        return [HybridRow(cols, r) for r in rows]

    @property
    def rowcount(self) -> int:
        return getattr(self._cur, "rowcount", -1)


class CompatConnection:
    """统一封装 Postgres 与 SQLite 连接，对外保持一致的 execute / executescript / commit / close 接口。"""

    def __init__(self, raw_conn: Any, is_pg: bool) -> None:
        self._conn = raw_conn
        self._is_pg = is_pg

    def execute(self, sql: str, params: Iterable[Any] | None = None) -> CompatCursor:
        if self._is_pg:
            pg_sql = _convert_qmark_sql_to_pyformat(sql)
            cur = self._conn.cursor()
            if params is None:
                cur.execute(pg_sql)
            else:
                cur.execute(pg_sql, tuple(params))
            return CompatCursor(cur, is_pg=True)

        if params is None:
            cur = self._conn.execute(sql)
        else:
            cur = self._conn.execute(sql, tuple(params))
        return CompatCursor(cur, is_pg=False)

    def executescript(self, script: str) -> None:
        if not self._is_pg:
            self._conn.executescript(script)
            return
        statements = [stmt.strip() for stmt in script.split(";") if stmt.strip()]
        cur = self._conn.cursor()
        for stmt in statements:
            cur.execute(_convert_qmark_sql_to_pyformat(stmt))
        cur.close()

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()


def get_db_connection() -> CompatConnection:
    pg_url = get_postgres_url()
    if pg_url:
        if psycopg is None:
            raise RuntimeError(
                "已检测到 Postgres 数据库环境变量，但未安装 psycopg[binary]，请先安装依赖。"
            )
        raw = psycopg.connect(pg_url, connect_timeout=10)
        return CompatConnection(raw, is_pg=True)

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    raw_sq = sqlite3.connect(DB_PATH)
    raw_sq.row_factory = sqlite3.Row
    return CompatConnection(raw_sq, is_pg=False)
