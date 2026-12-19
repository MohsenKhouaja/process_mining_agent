"""The six model-visible tools: name, description, argument schema, implementation."""
from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from observe.charts.spec import ChartSpec
from observe.tools.analysis import RunAnalysisArgs, run_analysis
from observe.tools.args import ArgFix, repair_run_sql_args
from observe.tools.base import ToolContext, ToolResult
from observe.tools.chart import render_chart
from observe.tools.cost import CostModelArgs, cost_model
from observe.tools.schema import get_schema
from observe.tools.pm4py import Pm4pyArgs, pm4py
from observe.tools.sql import run_sql
from observe.tools.todo import TodoWriteArgs, todo_write
from pydantic import Field


class GetSchemaArgs(BaseModel):
    section: str = Field("overview", description="overview | tables | activities | object_types | attributes")


class RunSqlArgs(BaseModel):
    # purpose first: if a value ever swallows what follows it, nothing important follows the SQL
    purpose: str = Field("", max_length=120, description="Optional. A few words: what this query answers (shown to the user).")
    query: str = Field(description="The SQL text only: one DuckDB SELECT/WITH query against the canonical tables (see get_schema). "
                                   "No JSON, no other arguments and no surrounding quotes inside it.")


@dataclass
class ToolSpec:
    name: str
    description: str
    args_model: type[BaseModel]
    fn: Callable[..., Awaitable[ToolResult]]
    repair: Callable[[Any], ArgFix] | None = None     # bounded fix-up of malformed model arguments

    def openai_schema(self) -> dict[str, Any]:
        schema = self.args_model.model_json_schema()
        schema.pop("title", None)
        return {"type": "function", "function": {"name": self.name, "description": self.description, "parameters": schema}}


async def _get_schema(ctx: ToolContext, **kw: Any) -> ToolResult:
    s = kw.get("section", "overview")
    if s not in ("overview", "tables", "activities", "object_types", "attributes"):
        return ToolResult("section must be one of overview, tables, activities, object_types, attributes", None, is_error=True)
    return await get_schema(ctx, s)  # type: ignore[arg-type]


TOOLS: list[ToolSpec] = [
    ToolSpec("get_schema", "Read this dataset's vocabulary: object types, activities (exact, case-sensitive names), tables and columns, "
             "case notions, money attributes and data-quality notes. Use it before writing SQL or choosing an object_type.",
             GetSchemaArgs, _get_schema),
    ToolSpec("run_analysis", "The quick first screen: a canned, deterministic analysis with its chart(s) auto-attached for the user: overview (cases, "
             "paths, deviation %, rework %), variants (most common paths), activity_frequency, throughput, durations, bottlenecks (mean wait per "
             "step-pair with support n, plus the pm4py temporal profile and the most unpredictable waits), rework (repeated steps, plus pm4py "
             "immediate repeats), resources (who carries the load, coverage %, plus the pm4py handover network and organisational roles). "
             "Then go deeper with pm4py. Choose object_type = the case notion that matches the question (see get_schema).",
             RunAnalysisArgs, lambda ctx, **kw: run_analysis(ctx, kw["analysis"], kw.get("object_type"), kw.get("params"))),
    ToolSpec("pm4py", "Process mining, the deep step for finding what to automate: call any tool of the pm4py server (full list with arguments in "
             "the system prompt). Use it for who hands work to whom and who works together (manual handovers), organisational roles, the temporal "
             "profile (how long between any two steps, and how unpredictable), the directly-follows graph with performance, declare rules, "
             "conformance, filters and the object-centric tools. One call is enough: a discover_* tool returns its readable result directly. "
             "Durations come back in min / h / d. No diagrams.",
             Pm4pyArgs, lambda ctx, **kw: pm4py(ctx, kw["tool"], kw.get("args"), kw.get("case_type"))),
    ToolSpec("run_sql", "Run one read-only DuckDB query over the canonical tables for anything the canned analyses don't cover. "
             "Returns a preview and a resultId. It does not draw a chart; call render_chart with the resultId if one helps.",
             RunSqlArgs, lambda ctx, **kw: run_sql(ctx, kw["query"], kw.get("purpose", "")), repair_run_sql_args),
    ToolSpec("render_chart", "Draw a chart or table from a stored result (resultId from run_sql or run_analysis). You supply presentation only "
             "(type, title, xKey, series / tiles / columns); rows come from the stored result. Types: stat, bar, hbar, grouped-bar, stacked-bar, "
             "area, line, histogram, table.", ChartSpec, lambda ctx, **kw: render_chart(ctx, **kw)),
    ToolSpec("cost_model", "Size automation value. action=get shows the editable assumptions; set overrides rates/minutes/exception rate; "
             "estimate computes labor saved per year (minutes x rate, annualised, less exceptions) and the real money in scope (summed over distinct "
             "owning objects) for automate_activities (exact names). Labor and cash are reported on separate lines.",
             CostModelArgs, lambda ctx, **kw: cost_model(ctx, **kw)),
    ToolSpec("todo_write", "Plan multi-step work: replace the pinned checklist (max 8 items, at most one in_progress). Use only when 3+ analyses are needed.",
             TodoWriteArgs, lambda ctx, **kw: todo_write(ctx, kw["todos"])),
]
BY_NAME = {t.name: t for t in TOOLS}
