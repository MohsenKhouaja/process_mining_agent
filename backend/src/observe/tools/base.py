"""Shared types for the model-visible tools. Every tool returns (content for the LLM, artifact for the UI)."""
from __future__ import annotations

import os
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

from observe.analyses.catalog import AnalysisEngine
from observe.charts.spec import ChartBlock
from observe.config import DatasetConfig
from observe.cost.model import CostEngine
from observe.mcp.duck import QueryResult
from observe.results.store import ResultStore
from observe.taxonomy import Taxonomy

# The agent explores freely. One loop guard remains: a model that repeats itself forever can't drain the API key.
MAX_TOOL_CALLS = int(os.environ.get("OBSERVE_MAX_TOOL_CALLS", "40"))
MAX_SAME_SQL_FAILURES = 3   # the identical query failing 3 times in a row is a loop, not exploration


class QueryClient(Protocol):
    async def execute(self, sql: str) -> QueryResult: ...
    async def explain(self, sql: str) -> None: ...
    async def count_rows(self, sql: str) -> int | None: ...


@dataclass
class DatasetRuntime:
    cfg: DatasetConfig
    tax: Taxonomy
    sql: QueryClient
    analyses: AnalysisEngine
    cost: CostEngine
    pm4py: Any = None   # HandleManager when the pm4py MCP is wired (None in local/test runtimes)


@dataclass
class Deps:
    runtimes: dict[str, DatasetRuntime]
    store: ResultStore


def new_turn() -> dict[str, Any]:
    return {"llm_calls": 0, "tool_calls": 0, "run_sql_calls": 0, "consecutive_sql_failures": 0,
            "last_failed_sql_fp": None, "cost_usd": 0.0, "input_tokens": 0, "output_tokens": 0, "limit_hit": None,
            "arg_parse_failures": 0, "arg_repairs": 0, "arg_errors": 0}


def bump(turn: dict[str, Any], key: str) -> None:
    """Increment a turn counter (turns checkpointed before the counter existed start at 0)."""
    turn[key] = int(turn.get(key) or 0) + 1


@dataclass
class ToolContext:
    deps: Deps
    dataset_id: str
    thread_id: str
    turn: dict[str, Any] = field(default_factory=new_turn)
    cost_assumptions: dict[str, Any] | None = None
    todos: list[dict[str, Any]] = field(default_factory=list)
    emit: Callable[[dict[str, Any]], None] = lambda ev: None
    tool_call_id: str = ""

    @property
    def rt(self) -> DatasetRuntime:
        return self.deps.runtimes[self.dataset_id]

    def status(self, phase: str, message: str) -> None:
        self.emit({"type": "data-status", "data": {"toolCallId": self.tool_call_id, "phase": phase, "message": message[:80]},
                   "transient": True})


@dataclass
class ToolResult:
    content: str
    artifact: dict[str, Any] | None = None
    state_update: dict[str, Any] = field(default_factory=dict)   # e.g. {"todos": [...], "cost_assumptions": {...}}
    is_error: bool = False                                        # the *model* should treat it as a failed call


def block_to_wire(block: ChartBlock) -> dict[str, Any]:
    d = block.model_dump(mode="json", exclude_none=True)
    d.setdefault("overflow", None)
    d.setdefault("data", [])
    return d


def fingerprint(sql: str) -> str:
    return re.sub(r"\s+", " ", sql.strip().rstrip(";")).lower()
