"""A scripted chat model for tests, replays and fixtures: no network, no cost. Streams like a real model.

The graph only uses `bind_tools()` and `astream()`, so this is a small duck-typed class."""
from __future__ import annotations

import json
import re
from collections.abc import AsyncIterator, Callable
from typing import Any

from langchain_core.messages import AIMessage, AIMessageChunk, BaseMessage

Step = AIMessage | Callable[[list[BaseMessage]], AIMessage]


def _usage(u: tuple[int, int]) -> dict[str, int]:
    return {"input_tokens": u[0], "output_tokens": u[1], "total_tokens": u[0] + u[1]}


def say(text: str, usage: tuple[int, int] = (1200, 80)) -> AIMessage:
    return AIMessage(content=text, usage_metadata=_usage(usage))


def call(name: str, args: dict[str, Any], cid: str, text: str = "", usage: tuple[int, int] = (1500, 60)) -> AIMessage:
    return AIMessage(content=text, tool_calls=[{"name": name, "args": args, "id": cid, "type": "tool_call"}],
                     usage_metadata=_usage(usage))


def raw_call(name: str, raw_args: str, cid: str, usage: tuple[int, int] = (1500, 60)) -> AIMessage:
    """A tool call whose streamed argument text is exactly `raw_args` (may be invalid JSON, as providers sometimes send)."""
    from langchain_core.utils.json import parse_partial_json

    return AIMessage(content="", tool_calls=[{"name": name, "args": parse_partial_json(raw_args) or {}, "id": cid, "type": "tool_call"}],
                     additional_kwargs={"raw_args": raw_args}, usage_metadata=_usage(usage))


class ScriptedChatModel:
    """Returns the scripted steps in order; with `repeat_last` the last step repeats forever."""

    def __init__(self, steps: list[Step], repeat_last: bool = False):
        self.steps, self.repeat_last = steps, repeat_last
        self.i = 0
        self.seen: list[dict[str, Any]] = []     # {"messages": [...], "tools_bound": bool} per call

    def bind_tools(self, tools: Any, **kwargs: Any) -> _Bound:  # noqa: ARG002
        return _Bound(self, True)

    def astream(self, messages: list[BaseMessage]) -> AsyncIterator[AIMessageChunk]:
        return _Bound(self, False).astream(messages)

    def _next(self, messages: list[BaseMessage], bound: bool) -> AIMessage:
        if self.i >= len(self.steps):
            if not self.repeat_last:
                raise RuntimeError("ScriptedChatModel ran out of steps")
            step = self.steps[-1]
        else:
            step = self.steps[self.i]
        self.i += 1
        self.seen.append({"messages": messages, "tools_bound": bound})
        return step(messages) if callable(step) else step


class _Bound:
    def __init__(self, owner: ScriptedChatModel, bound: bool):
        self.owner, self.bound = owner, bound

    async def astream(self, messages: list[BaseMessage]) -> AsyncIterator[AIMessageChunk]:
        m = self.owner._next(messages, self.bound)
        for piece in re.findall(r"\S+\s*", m.content if isinstance(m.content, str) else ""):
            yield AIMessageChunk(content=piece)
        for idx, tc in enumerate(m.tool_calls):
            raw = m.additional_kwargs.get("raw_args") if idx == 0 and "raw_args" in m.additional_kwargs else json.dumps(tc["args"])
            half = len(raw) // 2
            yield AIMessageChunk(content="", tool_call_chunks=[{"name": tc["name"], "args": raw[:half], "id": tc["id"], "index": idx}])
            yield AIMessageChunk(content="", tool_call_chunks=[{"name": None, "args": raw[half:], "id": None, "index": idx}])
        yield AIMessageChunk(content="", usage_metadata=m.usage_metadata)
