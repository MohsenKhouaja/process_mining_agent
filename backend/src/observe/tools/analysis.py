"""run_analysis: deterministic canned analyses with auto-attached charts."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from observe.analyses.catalog import ANALYSES, AnalysisOutput, AnalysisParams, RawBlock
from observe.charts.spec import ChartSpec, build_block
from observe.tools.base import ToolContext, ToolResult, block_to_wire


class ParamsIn(BaseModel):
    top_k: int = Field(8, ge=1, le=20)
    period: Literal["week", "month"] = "month"
    min_support: int = Field(30, ge=1)


class RunAnalysisArgs(BaseModel):
    analysis: Literal["overview", "variants", "activity_frequency", "throughput", "durations", "bottlenecks", "rework", "resources"]
    object_type: str | None = Field(None, description="Case notion (one of the case types in get_schema). Omit for the dataset default.")
    params: ParamsIn = ParamsIn()


def store_blocks(ctx: ToolContext, raws: list[RawBlock], source: dict[str, Any]) -> list[Any]:
    out = []
    for rb in raws:
        rid = ctx.deps.store.put(ctx.thread_id, ctx.dataset_id, rb.columns, rb.types, rb.rows, rb.total, {**source, "ordered": rb.ordered})
        spec = ChartSpec(**rb.spec, resultId=rid)
        out.append(build_block(spec, rb.columns, rb.types, rb.rows, rb.total, rb.ordered, rb.empty_reason))
    return out


async def run_analysis(ctx: ToolContext, analysis: str, object_type: str | None = None,
                       params: dict[str, Any] | ParamsIn | None = None) -> ToolResult:
    p = params if isinstance(params, ParamsIn) else ParamsIn(**(params or {}))
    ctx.status("running_analysis", f"Running {analysis.replace('_', ' ')}…")
    try:
        out: AnalysisOutput = await ctx.rt.analyses.analyse(
            analysis, object_type, AnalysisParams(top_k=p.top_k, period=p.period, min_support=p.min_support))
    except ValueError as e:
        return ToolResult(f"Analysis error: {e}", None, is_error=True)
    blocks = store_blocks(ctx, out.blocks, {"tool": "run_analysis", "analysis": analysis})
    digest = "\n".join(out.digest)
    refs = "; ".join(f"{b.spec.title} → {b.spec.resultId}" for b in blocks)
    deeper = ("\nNext, before you answer (skip only for a plain count or lookup): Go deeper with pm4py, the process-mining step "
              "(one call returns readable text):\n- " + "\n- ".join(out.next_steps)
              if out.next_steps and getattr(ctx.rt, "pm4py", None) is not None else "")
    content = (f"Analysis '{analysis}' on case notion '{out.object_type}' ({out.unit_label}), engine {out.engine}.\n{digest}\n"
               f"Result ids: {refs}.\nCharts are already shown to the user; don't repeat the table — interpret it for the business.{deeper}")
    art = {"kind": "analysis", "analysis": analysis, "objectType": out.object_type, "unitLabel": out.unit_label,
           "engine": out.engine, "blocks": [block_to_wire(b) for b in blocks]}
    return ToolResult(content, art)
