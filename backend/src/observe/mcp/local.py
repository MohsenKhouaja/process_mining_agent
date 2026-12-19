"""A `SqlRunner` backed by a local read-only DuckDB connection: same SQL text the MCP gets, for tests/evals."""
from __future__ import annotations

import asyncio
from pathlib import Path

import duckdb

from observe.mcp.duck import QueryResult, _coerce


class LocalDuck:
    def __init__(self, path: Path | str):
        self.con = duckdb.connect(str(path), read_only=True)

    async def execute(self, sql: str) -> QueryResult:
        def go():
            cur = self.con.execute(sql)
            cols = [d[0] for d in cur.description]
            types = [str(d[1]) for d in cur.description]
            rows = [list(r) for r in cur.fetchall()]
            return cols, types, rows

        cols, types, rows = await asyncio.to_thread(go)
        return QueryResult(cols, types, _coerce(rows, types))
