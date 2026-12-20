"""cost_model: assumptions get/set and savings estimate (labor and cash kept apart)."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from observe.tools.analysis import store_blocks
from observe.tools.base import ToolContext, ToolResult, block_to_wire


class CostModelArgs(BaseModel):
    action: Literal["get", "set", "estimate"]
    role_rates: dict[str, float] | None = Field(None, description="set: role -> hourly rate")
    handling_minutes: dict[str, float] | None = Field(None, description="set: activity -> minutes of human handling")
    activity_roles: dict[str, str] | None = Field(None, description="set: activity -> role")
    exception_rate: float | None = Field(None, ge=0, le=1, description="set: share of cases that still need a human")
    object_type: str | None = Field(None, description="estimate: case notion; omit for the dataset's money family")
    automate_activities: list[str] | None = Field(None, description="estimate: exact activity names that become ~0 handling")


async def cost_model(ctx: ToolContext, **kw) -> ToolResult:
    args = CostModelArgs(**kw)
    ctx.status("computing_cost", "Computing the cost estimate…")
    try:
        out = await ctx.rt.cost.run(args.action, args.object_type, args.automate_activities, ctx.cost_assumptions,
                                    args.role_rates, args.handling_minutes, args.activity_roles, args.exception_rate)
    except ValueError as e:
        return ToolResult(f"Cost model error: {e}", None, is_error=True)
    blocks = store_blocks(ctx, out.blocks, {"tool": "cost_model"})
    content = "\n".join(out.digest) + "\nThe figures and assumptions are already shown to the user. Report labor and cash separately, conservatively, and lead with the provable count."
    art = {"kind": "cost", "action": args.action, "blocks": [block_to_wire(b) for b in blocks], "assumptionsChanged": out.assumptions_changed}
    if out.what_if:
        art["whatIf"] = out.what_if
    upd = {"cost_assumptions": out.assumptions} if args.action == "set" else {}
    return ToolResult(content, art, state_update=upd)
