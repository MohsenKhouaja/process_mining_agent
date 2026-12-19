"""A `SqlRunner` backed by a local read-only DuckDB connection: same SQL text the MCP gets, for tests/evals."""
from __future__ import annotations

import asyncio
from pathlib import Path

import duckdb

from observe.mcp.duck import QueryResult, _coerce


class LocalDuck:
    def __init__(self, path: Path | str):
        self.con = duckdb.connect(str(path), read_only=True)

    async def execute_raw(self, sql: str) -> QueryResult:
        def go():
            cur = self.con.execute(sql)
            cols = [d[0] for d in cur.description]
            types = [str(d[1]) for d in cur.description]
            rows = [list(r) for r in cur.fetchall()]
            return cols, types, rows

        cols, types, rows = await asyncio.to_thread(go)
        return QueryResult(cols, types, _coerce(rows, types))

    async def execute(self, sql: str) -> QueryResult:
        return await self._guarded(sql, "execute")

    # same surface as DuckClient (explain / count_rows), with duckdb errors mapped to typed SqlFailure
    async def explain(self, sql: str) -> None:
        await self._guarded("EXPLAIN " + sql, "explain")

    async def count_rows(self, sql: str) -> int | None:
        try:
            r = await self._guarded(f"select count(*) from (\n{sql}\n) _q", "execute")
            return int(r.rows[0][0])
        except Exception:  # noqa: BLE001
            return None

    async def _guarded(self, sql: str, stage: str) -> QueryResult:
        import json as _json

        from observe.sql.errors import SqlFailure, parse_mcp_error

        try:
            return await self.execute_raw(sql)
        except duckdb.Error as e:
            et = type(e).__name__
            et = et if et.endswith("Exception") else et.replace("Error", "Exception")
            text = "Error calling tool 'execute_query': " + _json.dumps({"success": False, "error": str(e), "errorType": et})
            raise SqlFailure(parse_mcp_error(text, stage)) from None  # type: ignore[arg-type]
