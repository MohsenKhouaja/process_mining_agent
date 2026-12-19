"""Thin wrapper over the MotherDuck MCP `execute_query`: typed results and typed errors."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from observe.mcp.supervisor import McpSupervisor, TransientToolError
from observe.sql.errors import SqlError, SqlFailure, Stage, parse_mcp_error


@dataclass
class QueryResult:
    columns: list[str]
    column_types: list[str]
    rows: list[list[Any]]
    truncated: bool = False
    warning: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)


class DuckClient:
    def __init__(self, sup: McpSupervisor, dataset_id: str, timeout: float = 30.0):
        self.sup, self.server, self.timeout = sup, f"md-{dataset_id}", timeout

    async def _run(self, sql: str, stage: Stage) -> QueryResult:
        for attempt in (0, 1):
            try:
                r = await self.sup.call(self.server, "execute_query", {"sql": sql}, timeout=self.timeout)
                break
            except TransientToolError:
                if attempt == 1:
                    raise SqlFailure(SqlError(kind="transient", stage=stage, error_type="McpRestart",
                                              message="The query service restarted twice; try a simpler query.")) from None
        if r.is_error or not (r.structured and r.structured.get("success")):
            raise SqlFailure(parse_mcp_error(r.text, stage))
        d = r.structured
        types = d.get("columnTypes", [])
        return QueryResult(
            columns=d["columns"], column_types=types, rows=_coerce(d["rows"], types),
            truncated=bool(d.get("truncated")), warning=d.get("warning"),
        )

    async def explain(self, sql: str) -> None:
        await self._run("EXPLAIN " + sql, "explain")

    async def execute(self, sql: str) -> QueryResult:
        return await self._run(sql, "execute")

    async def count_rows(self, sql: str) -> int | None:
        """count(*) of a query, or None when that fails (the caller then reports a lower bound)."""
        try:
            r = await self._run(f"select count(*) from (\n{sql}\n) _q", "execute")
            return int(r.rows[0][0])
        except SqlFailure:
            return None


def _coerce(rows: list[list[Any]], types: list[str]) -> list[list[Any]]:
    """The MCP serialises DECIMAL as strings; give charts and the cost tool real numbers."""
    dec = [i for i, t in enumerate(types) if t.upper().startswith("DECIMAL")]
    if not dec:
        return rows
    for r in rows:
        for i in dec:
            if isinstance(r[i], str):
                try:
                    r[i] = float(r[i])
                except ValueError:
                    pass
    return rows
