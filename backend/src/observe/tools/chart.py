"""render_chart: a model-chosen chart over a stored run_sql result (presentation only; rows come from the store)."""
from __future__ import annotations

from typing import Any

from pydantic import ValidationError

from observe.charts.spec import ChartBlock, ChartSpec, build_block
from observe.tools.base import ToolContext, ToolResult, block_to_wire


def _invalid_artifact(raw: dict[str, Any], reason: str) -> dict[str, Any]:
    return {"kind": "chart", "block": {"spec": raw, "status": "invalid", "data": [], "overflow": None, "invalidReason": reason}}


async def render_chart(ctx: ToolContext, **raw: Any) -> ToolResult:
    try:
        spec = ChartSpec(**raw)
    except ValidationError as e:
        msg = "; ".join(f"{'.'.join(str(x) for x in err['loc'])}: {err['msg']}" for err in e.errors())[:300]
        return ToolResult(f"Chart spec invalid: {msg}. Fix the spec and call render_chart again.", _invalid_artifact(raw, msg), is_error=True)
    stored = ctx.deps.store.get(ctx.thread_id, spec.resultId)
    if stored is None:
        reason = "unknown resultId"
        return ToolResult(f"Unknown resultId {spec.resultId} for this conversation. Use a resultId from a run_sql or run_analysis result.",
                          {"kind": "chart", "block": {"spec": spec.model_dump(exclude_none=True), "status": "invalid", "data": [], "overflow": None,
                                                      "invalidReason": reason}}, is_error=True)
    block: ChartBlock = build_block(spec, stored.columns, stored.column_types, stored.rows, stored.total,
                                    ordered=bool(stored.source.get("ordered")))
    if block.status == "invalid":
        return ToolResult(f"Chart invalid: {block.invalidReason}. Available columns: {', '.join(stored.columns)}. Fix the spec and retry.",
                          {"kind": "chart", "block": block_to_wire(block)}, is_error=True)
    shown = len(block.data)
    tot = block.overflow.total if block.overflow else shown
    return ToolResult(f"Rendered {spec.type} '{spec.title}' from {spec.resultId} ({shown} of {tot} rows).",
                      {"kind": "chart", "block": block_to_wire(block)})
