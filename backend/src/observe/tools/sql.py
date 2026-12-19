"""run_sql: structural check -> EXPLAIN -> execute -> warnings -> store -> preview."""
from __future__ import annotations

import re
import time
from typing import Any

import sqlglot
from sqlglot import exp
from sqlglot.errors import SqlglotError

from observe.sql.errors import SqlError, SqlFailure
from observe.sql.format import format_preview
from observe.sql.validate import structural_check
from observe.sql.warnings import ocel_warnings, warnings_block
from observe.tools.base import (MAX_RUN_SQL, MAX_SAME_SQL_FAILURES, ToolContext, ToolResult, fingerprint)

PREVIEW_ROWS = 20


def _is_ordered(sql: str) -> bool:
    try:
        t = sqlglot.parse_one(sql, read="duckdb")
        return bool(t.args.get("order")) or any(isinstance(n, exp.Order) for n in [t.args.get("order")] if n)
    except SqlglotError:
        return bool(re.search(r"\border\s+by\b", sql, re.I))


def _error_artifact(purpose: str, query: str, e: SqlError) -> dict[str, Any]:
    return {"kind": "sql", "status": "error", "purpose": purpose, "query": query,
            "error": {"kind": e.kind, "stage": e.stage, "errorType": e.error_type, "message": e.message,
                      "line": e.line, "fragment": e.fragment, "hint": e.hint}}


async def run_sql(ctx: ToolContext, query: str, purpose: str = "") -> ToolResult:
    turn = ctx.turn
    purpose = (purpose or "Run a query")[:120]
    if turn["run_sql_calls"] >= MAX_RUN_SQL:
        turn["limit_hit"] = turn["limit_hit"] or "run_sql"
        return ToolResult(f"Budget reached: at most {MAX_RUN_SQL} SQL queries per question. Answer now from what you have "
                          "and say what you could not check.", {"kind": "sql", "status": "error", "purpose": purpose, "query": query,
                          "error": {"kind": "fatal", "stage": "structure", "errorType": "BudgetReached", "message": "SQL budget reached for this question."}}, is_error=True)
    fp = fingerprint(query)
    if turn["last_failed_sql_fp"] == fp and turn["consecutive_sql_failures"] >= MAX_SAME_SQL_FAILURES:
        e = SqlError(kind="fatal", stage="structure", error_type="RepeatedFailure",
                     message=f"This exact query failed {MAX_SAME_SQL_FAILURES} times; change the approach or explain the limitation.")
        return ToolResult(e.to_tool_message(), _error_artifact(purpose, query, e), is_error=True)
    t0 = time.perf_counter()

    def fail(e: SqlError, q: str) -> ToolResult:
        turn["consecutive_sql_failures"] = turn["consecutive_sql_failures"] + 1 if turn["last_failed_sql_fp"] == fp else 1
        turn["last_failed_sql_fp"] = fp
        return ToolResult(e.to_tool_message(), _error_artifact(purpose, q, e), is_error=True)

    ctx.status("validating_sql", "Checking the query…")
    g = structural_check(query)
    if not g.ok:
        if g.malformed:   # broken argument text: tell the model, but spend neither budget
            e = SqlError(kind="retryable", stage="structure", error_type="MalformedQuery", message=g.reason)
            return ToolResult(e.to_tool_message(), _error_artifact(purpose, query, e), is_error=True)
        return fail(SqlError(kind="retryable" if "one statement" in g.reason.lower() or "empty" in g.reason.lower() else "fatal",
                             stage="structure", error_type="StructureCheck", message=g.reason), query)
    turn["run_sql_calls"] += 1    # only queries that reach DuckDB spend the SQL budget
    sql = g.sql
    sql_client = ctx.rt.sql
    try:
        ctx.status("explaining_sql", "Checking the query against the schema…")
        await sql_client.explain(sql)
        ctx.status("running_sql", "Running the query…")
        res = await sql_client.execute(sql)
    except SqlFailure as f:
        return fail(f.error, sql)
    n = len(res.rows)
    total: int | str | None = n
    capped = res.truncated or (g.injected_limit and n >= 500)
    if capped:
        counted = await sql_client.count_rows(g.base_sql)
        total = counted if counted is not None else f"≥{n}"
    turn["consecutive_sql_failures"], turn["last_failed_sql_fp"] = 0, None
    warns = ocel_warnings(sql, ctx.rt.tax)
    rid = ctx.deps.store.put(ctx.thread_id, ctx.dataset_id, res.columns, res.column_types, res.rows, total,
                             {"tool": "run_sql", "query": sql, "ordered": _is_ordered(g.base_sql)})
    content = warnings_block(warns) + format_preview(res.columns, res.rows, total, rid)
    status = "ok" if n else "empty"
    art = {"kind": "sql", "status": status, "purpose": purpose, "query": sql, "resultId": rid,
           "columns": [{"key": c, "type": ty} for c, ty in zip(res.columns, res.column_types or [""] * len(res.columns))],
           "rowCount": n, "total": total if isinstance(total, int) else int(re.sub(r"\D", "", str(total)) or n),
           "totalIsLowerBound": isinstance(total, str),
           "preview": [dict(zip(res.columns, r)) for r in res.rows[:PREVIEW_ROWS]], "warnings": warns,
           "elapsedMs": int((time.perf_counter() - t0) * 1000)}
    return ToolResult(content, art)
