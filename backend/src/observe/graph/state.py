from __future__ import annotations

from typing import Annotated, Any, TypedDict

from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages


class AgentState(TypedDict, total=False):
    messages: Annotated[list[AnyMessage], add_messages]
    dataset_id: str                       # fixed per thread
    todos: list[dict[str, Any]]
    turn: dict[str, Any]                  # per-turn budget; reset at each new human message
    cost_assumptions: dict[str, Any] | None
