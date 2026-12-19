"""pm4py: the model's door to the pm4py MCP server's tools (the catalog lists them; handles log_id/ocel_id are injected)."""
from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, Field

from observe.mcp.pm4py_catalog import RESOURCE_TOOLS, Catalog
from observe.mcp.supervisor import TransientToolError
from observe.tools.base import MAX_PM4PY_CALLS, ToolContext, ToolResult

CATALOG = Catalog.from_snapshot()
MODEL_CHARS = 6000
UI_CHARS = 4000


class Pm4pyArgs(BaseModel):
    tool: str = Field(description="A pm4py tool name from the pm4py tool list in the system prompt, e.g. discover_dfg.")
    args: dict[str, Any] = Field(default_factory=dict, description="That tool's arguments. Leave out log_id / ocel_id; they are filled in.")
    case_type: str | None = Field(None, description="Case notion for log_id (see get_schema). Omit for the dataset default.")


def _readable(text: str) -> str:
    """Server replies are JSON; abstract_* tools wrap prose in {"content": ...}. Hand the model the prose."""
    try:
        data = json.loads(text)
    except ValueError:
        return text
    if isinstance(data, dict) and set(data) <= {"content"} and isinstance(data.get("content"), str):
        return data["content"].strip()
    return json.dumps(data, indent=1, ensure_ascii=False)


async def pm4py(ctx: ToolContext, tool: str, args: dict[str, Any] | None = None, case_type: str | None = None) -> ToolResult:
    args = dict(args or {})
    bad = CATALOG.validate(tool, args)
    if bad:
        return ToolResult(bad, None, is_error=True)
    handles = getattr(ctx.rt, "pm4py", None)
    if handles is None:
        return ToolResult("pm4py is not available in this deployment.", None, is_error=True)
    ctx.turn["pm4py_calls"] = ctx.turn.get("pm4py_calls", 0) + 1
    if ctx.turn["pm4py_calls"] > MAX_PM4PY_CALLS:
        return ToolResult(f"pm4py budget reached ({MAX_PM4PY_CALLS} calls this question). Answer with what you have.", None, is_error=True)
    cfg = ctx.rt.cfg
    ct = case_type or cfg.case_types.default
    if ct not in cfg.case_types.build:
        return ToolResult(f"Unknown case_type '{ct}'. Choose one of: {', '.join(cfg.case_types.build)}.", None, is_error=True)
    props = CATALOG.all[tool]["input_schema"].get("properties", {})
    ctx.status("running_analysis", f"pm4py: {tool.replace('_', ' ')}…")
    try:
        r = await handles.invoke(ctx.dataset_id, ct, tool, args, need_log="log_id" in props, need_ocel="ocel_id" in props,
                                 resource_variant=tool in RESOURCE_TOOLS)
    except TransientToolError as e:
        return ToolResult(f"pm4py did not answer in time ({e}). Try a smaller step or a different approach.", None, is_error=True)
    except RuntimeError as e:
        return ToolResult(f"pm4py could not prepare the log: {e}", None, is_error=True)
    text = _readable(r.text)
    if r.is_error:
        hint = " The handle has expired or never existed; run the discover_* step again." if "No artifact for handle" in text else ""
        return ToolResult(f"pm4py {tool} failed: {text[:600]}{hint}", None, is_error=True)
    cut = len(text) > MODEL_CHARS
    body = text[:MODEL_CHARS] + (f"\n[truncated: {len(text) - MODEL_CHARS} more characters]" if cut else "")
    uses = "log_id" in props
    scope = f"case notion '{ct}' ({'unassigned resources shown as (unassigned)' if tool in RESOURCE_TOOLS else 'flat log'})" if uses else "object-centric log"
    content = (f"pm4py {tool} on {scope}. Durations are in seconds.\n{body}\n"
               "Ids in this reply (…_id) can be passed to later pm4py calls. Interpret for the business; the user sees the raw output collapsed.")
    art = {"kind": "pm4py", "tool": tool, "caseType": ct if uses else None, "text": text[:UI_CHARS], "truncated": len(text) > UI_CHARS}
    return ToolResult(content, art)
