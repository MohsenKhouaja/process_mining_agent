"""Production wiring for the FastAPI lifespan: MCP sessions, handles, runtimes, checkpointer, graph."""
from __future__ import annotations

import logging
from contextlib import AsyncExitStack
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from observe.api.runner import AgentRunner
from observe.api.whatif import WhatIf
from observe.graph.build import build_graph
from observe.mcp.handles import HandleManager
from observe.mcp.supervisor import McpSupervisor, default_specs
from observe.results.store import ResultStore
from observe.runtime import build_mcp_runtime
from observe.tools.base import Deps

log = logging.getLogger("observe.agent")


@dataclass
class Agent:
    runner: AgentRunner
    health: Any
    supervisor: McpSupervisor
    whatif: Any = None


async def build_agent(stack: AsyncExitStack, data: Path, ids: list[str], store: ResultStore) -> Agent:
    sup = McpSupervisor(default_specs(ids))
    await sup.start(eager=["pm4py", f"md-{ids[0]}"])
    stack.push_async_callback(sup.stop)
    handles = HandleManager(sup)
    try:
        await handles.preload([ids[0]])
    except Exception as e:  # noqa: BLE001 - lazy load on first analysis instead
        log.warning("pm4py preload failed: %r", e)
    deps = Deps({i: build_mcp_runtime(i, sup, handles) for i in ids}, store)
    saver = await stack.enter_async_context(AsyncSqliteSaver.from_conn_string(str(data / "checkpoints.sqlite")))
    graph = build_graph(deps, saver)
    return Agent(AgentRunner(graph), sup.health, sup, WhatIf(deps, graph))
