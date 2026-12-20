"""Live what-if for the cost card: recompute an estimate with the user's assumptions, without calling the model.

The new assumptions are written into the thread's graph state (`cost_assumptions`), so the model's next
`cost_model` call uses them and the system prompt tells it what the user set."""
from __future__ import annotations

from typing import Any

from observe.tools.base import Deps, block_to_wire
from observe.charts.spec import ChartSpec, build_block


class WhatIf:
    def __init__(self, deps: Deps, graph: Any):
        self.deps, self.graph = deps, graph

    async def run(self, thread_id: str, dataset_id: str, object_type: str | None, automate: list[str],
                  overrides: dict[str, Any] | None, reset: bool = False) -> dict[str, Any]:
        rt = self.deps.runtimes[dataset_id]
        cfg = {"configurable": {"thread_id": thread_id}}
        state = (await self.graph.aget_state(cfg)).values
        prior: dict[str, Any] = {} if reset else (state.get("cost_assumptions") or {})
        ov = overrides or {}
        merged = (await rt.cost.run("set", object_type, None, prior, ov.get("role_rates"), ov.get("handling_minutes"),
                                    ov.get("activity_roles"), ov.get("exception_rate"))).assumptions
        out = await rt.cost.run("estimate", object_type, automate, merged)    # raises ValueError on bad input
        blocks = []
        for rb in out.blocks:
            rid = self.deps.store.put(thread_id, dataset_id, rb.columns, rb.types, rb.rows, rb.total, {"tool": "cost_whatif", "ordered": rb.ordered})
            blocks.append(block_to_wire(build_block(ChartSpec(**rb.spec, resultId=rid), rb.columns, rb.types, rb.rows, rb.total, rb.ordered)))
        await self.graph.aupdate_state(cfg, {"cost_assumptions": merged or None}, as_node="tools")
        return {"kind": "cost", "action": "estimate", "blocks": blocks, "assumptionsChanged": True, "whatIf": out.what_if}
