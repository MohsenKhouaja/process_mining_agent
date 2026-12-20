"""TurnRunner: turns one user message into the wire event stream (start ... finish)."""
from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator
from typing import Any, Protocol

from langchain_core.messages import HumanMessage, RemoveMessage

from observe.graph.build import RECURSION_LIMIT
from observe.llm import current_slug

log = logging.getLogger("observe.runner")


class TurnRunner(Protocol):
    def stream_turn(self, thread_id: str, dataset_id: str, text: str, *, retry: bool = False) -> AsyncIterator[dict[str, Any]]: ...


def classify_error(e: BaseException) -> tuple[str, str]:
    """(code, user-facing text) for a turn-level failure."""
    name = type(e).__name__
    status = getattr(e, "status_code", None)
    msg = str(e).lower()
    if status == 402 or "insufficient" in msg and "credit" in msg or "credit limit" in msg or "key limit" in msg:
        return "budget_exhausted", "The demo is out of credit right now."
    if "context length" in msg or "context_length" in msg or "too many tokens" in msg or "prompt is too long" in msg:
        return "context_too_long", "This conversation has grown too long for the model. Start a new conversation to keep going."
    if name in {"APIConnectionError", "APITimeoutError", "RateLimitError", "InternalServerError", "APIStatusError",
                "AuthenticationError", "PermissionDeniedError", "NotFoundError", "BadRequestError", "TimeoutException"} or status:
        return "provider_unavailable", "The model provider is unavailable. Please retry in a moment."
    return "internal", "Something went wrong on our side. Please try again."


class AgentRunner:
    def __init__(self, graph: Any):
        self.graph = graph

    async def _rewind(self, cfg: dict[str, Any], text: str) -> list[Any]:
        """A retry replaces the failed exchange: remove the last question (if it is this one) and everything after it."""
        msgs = (await self.graph.aget_state(cfg)).values.get("messages") or []
        idx = next((i for i in range(len(msgs) - 1, -1, -1) if isinstance(msgs[i], HumanMessage)), None)
        if idx is None or str(msgs[idx].content).strip() != text.strip():
            return []
        return [RemoveMessage(id=m.id) for m in msgs[idx:] if m.id]

    async def stream_turn(self, thread_id: str, dataset_id: str, text: str, *, retry: bool = False) -> AsyncIterator[dict[str, Any]]:
        cfg = {"configurable": {"thread_id": thread_id}, "recursion_limit": RECURSION_LIMIT}
        yield {"type": "start", "messageId": "msg_a_" + uuid.uuid4().hex[:10]}
        try:
            removed = await self._rewind(cfg, text) if retry else []
            inp = {"messages": [*removed, HumanMessage(text)], "dataset_id": dataset_id}
            async for ev in self.graph.astream(inp, cfg, stream_mode="custom"):
                yield ev
        except Exception as e:  # noqa: BLE001
            code, txt = classify_error(e)
            log.warning("turn failed (%s): %r", code, e)
            yield {"type": "error", "errorText": txt, "code": code}
        try:
            st = (await self.graph.aget_state(cfg)).values
            t = st.get("turn") or {}
            yield {"type": "data-usage", "data": {
                "llmCalls": t.get("llm_calls", 0), "toolCalls": t.get("tool_calls", 0), "inputTokens": t.get("input_tokens", 0),
                "outputTokens": t.get("output_tokens", 0), "costUsd": t.get("cost_usd", 0.0), "limitHit": t.get("limit_hit"),
                "argParseFailures": t.get("arg_parse_failures", 0), "argRepairs": t.get("arg_repairs", 0),
                "argErrors": t.get("arg_errors", 0),
                "model": current_slug()}}
        except Exception:  # noqa: BLE001
            pass
        yield {"type": "finish"}
