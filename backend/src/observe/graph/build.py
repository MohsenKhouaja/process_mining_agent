from __future__ import annotations

from collections.abc import Callable
from typing import Any

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage
from langgraph.graph import END, START, StateGraph

from observe.graph.nodes import make_nodes
from observe.graph.state import AgentState
from observe.llm import ModelProfile
from observe.tools.base import MAX_TOOL_CALLS, Deps

RECURSION_LIMIT = 2 * MAX_TOOL_CALLS + 6


def route_after_root(state: dict[str, Any]) -> str:
    last = state["messages"][-1]
    return "tools" if isinstance(last, AIMessage) and last.tool_calls else "end"


def build_graph(deps: Deps, checkpointer: Any = None, model_factory: Callable[[], BaseChatModel] | None = None,
                profile: ModelProfile | None = None):
    turn_init, root, tools = make_nodes(deps, model_factory, profile)
    g = StateGraph(AgentState)
    g.add_node("turn_init", turn_init)
    g.add_node("root", root)
    g.add_node("tools", tools)
    g.add_edge(START, "turn_init")
    g.add_edge("turn_init", "root")
    g.add_conditional_edges("root", route_after_root, {"tools": "tools", "end": END})
    g.add_edge("tools", "root")
    return g.compile(checkpointer=checkpointer)
