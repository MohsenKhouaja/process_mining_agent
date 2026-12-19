"""pm4py: the model's door to the pm4py MCP server's tools (the catalog lists them; handles log_id/ocel_id are injected)."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from observe.mcp import pm4py_run
from observe.mcp.pm4py_catalog import READ_BACK, RESOURCE_TOOLS
from observe.mcp.pm4py_text import tidy
from observe.mcp.supervisor import TransientToolError
from observe.tools.base import MAX_PM4PY_CALLS, ToolContext, ToolResult

CATALOG = pm4py_run.CATALOG
#: The tool names as a schema enum, business-relevant groups first, so the tool definition itself says what pm4py can do.
ToolName = Literal[tuple(CATALOG.ordered_names())]  # type: ignore[valid-type]
MODEL_CHARS = 6000
UI_CHARS = 4000


class Pm4pyArgs(BaseModel):
    tool: ToolName = Field(description="The pm4py tool (arguments for each are in the system prompt), e.g. discover_handover_network.")
    args: dict[str, Any] = Field(default_factory=dict, description="That tool's arguments. Leave out log_id / ocel_id; they are filled in.")
    case_type: str | None = Field(None, description="Case notion for log_id (see get_schema). Omit for the dataset default.")


async def pm4py(ctx: ToolContext, tool: str, args: dict[str, Any] | None = None, case_type: str | None = None) -> ToolResult:
    args = CATALOG.normalize(tool, dict(args or {}))
    bad = CATALOG.validate(tool, args)
    if bad:
        return ToolResult(bad, None, is_error=True)
    handles = getattr(ctx.rt, "pm4py", None)
    if handles is None:
        return ToolResult("pm4py is not available in this deployment.", None, is_error=True)
    for k in ("log_id", "ocel_id"):
        # a handle we loaded ourselves (copied from an earlier reply) may have expired or be the wrong variant: refill it
        if k in args and handles.is_base_handle(args[k]):
            args.pop(k)
    ctx.turn["pm4py_calls"] = ctx.turn.get("pm4py_calls", 0) + 1
    if ctx.turn["pm4py_calls"] > MAX_PM4PY_CALLS:
        return ToolResult(f"pm4py budget reached ({MAX_PM4PY_CALLS} calls this question). Answer with what you have.", None, is_error=True)
    cfg = ctx.rt.cfg
    ct = case_type or cfg.case_types.default
    if ct not in cfg.case_types.build:
        return ToolResult(f"Unknown case_type '{ct}'. Choose one of: {', '.join(cfg.case_types.build)}.", None, is_error=True)
    ctx.status("running_analysis", f"pm4py: {tool.replace('_', ' ')}…")
    try:
        r, read = await pm4py_run.run(handles, ctx.dataset_id, ct, tool, args)
    except TransientToolError as e:
        return ToolResult(f"pm4py did not answer in time ({e}). Try a smaller step or a different approach.", None, is_error=True)
    except RuntimeError as e:
        return ToolResult(f"pm4py could not prepare the log: {e}", None, is_error=True)
    text = tidy(r.text)
    if r.is_error:
        hint = " The handle has expired or never existed; run the discover_* step again." if "No artifact for handle" in text else ""
        return ToolResult(f"pm4py {tool} failed: {text[:600]}{hint}", None, is_error=True)
    if read is not None and not read.is_error:
        facts = ", ".join(f"{k}={v}" for k, v in (r.structured or {}).items() if isinstance(v, (str, int, float)) and k != "log_id")
        text = f"{tidy(read.text)}\n\n(read back with {READ_BACK[tool][0]}; {facts})"
    elif read is not None:
        text = f"{text}\n\n{READ_BACK[tool][0]} failed: {tidy(read.text)[:300]}. Call it yourself with the id above, or answer without it."
    cut = len(text) > MODEL_CHARS
    body = text[:MODEL_CHARS] + (f"\n[truncated: {len(text) - MODEL_CHARS} more characters]" if cut else "")
    props = pm4py_run.props(tool)
    uses = "log_id" in props
    if uses:
        scope = f" on case notion '{ct}'" + (" (events with no recorded resource left out)" if tool in RESOURCE_TOOLS else "")
    elif "ocel_id" in props:
        scope = " on the object-centric log"
    else:
        scope = ""
    content = (f"pm4py {tool}{scope}. Durations in the text are converted to min / h / d; plain JSON numbers of time are seconds.\n{body}\n"
               "A log_id returned by a filter_* tool narrows later calls when passed as args.log_id. Interpret for the business "
               "(what to automate, what it costs); the user sees the raw output collapsed.")
    art = {"kind": "pm4py", "tool": tool, "caseType": ct if uses else None, "text": text[:UI_CHARS], "truncated": len(text) > UI_CHARS}
    return ToolResult(content, art)
