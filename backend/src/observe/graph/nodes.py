"""Graph nodes: turn_init, root (LLM, streams to the custom channel), tools (sequential, capped)."""
from __future__ import annotations

import json
import logging
import uuid
from collections.abc import Callable
from typing import Any

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, SystemMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langgraph.config import get_stream_writer
from pydantic import ValidationError

from observe.graph.prompts import SYSTEM, dataset_block
from observe.llm import ModelProfile, get_model, get_profile, price
from observe.tools.args import parse_strict
from observe.tools.base import MAX_TOOL_CALLS, Deps, ToolContext, bump, new_turn
from observe.tools.registry import BY_NAME, TOOLS

BUDGET_NOTE = "Step limit reached for this question: do not call any more tools. Answer now with what you have."
COMPACT_CHARS = 400
RAW_LOG_CHARS = 4000
log = logging.getLogger("observe.graph")


def _writer() -> Callable[[dict[str, Any]], None]:
    try:
        return get_stream_writer()
    except Exception:  # noqa: BLE001 - outside a graph run (unit tests of helpers)
        return lambda ev: None


def compact_history(messages: list[Any]) -> list[Any]:
    """Tool results from earlier turns keep their first lines + resultIds; the current turn is left intact."""
    last_human = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=-1)
    out = []
    for i, m in enumerate(messages):
        if isinstance(m, ToolMessage) and i < last_human and isinstance(m.content, str) and len(m.content) > COMPACT_CHARS:
            head = m.content[:COMPACT_CHARS].rsplit("\n", 1)[0] if "\n" in m.content[:COMPACT_CHARS] else m.content[:COMPACT_CHARS]
            out.append(ToolMessage(content=head + " […compacted; rerun the tool if you need the detail]", tool_call_id=m.tool_call_id, name=m.name))
        else:
            out.append(m)
    return out


CANCELLED_NOTE = "Cancelled before this step finished: no result. Run it again if you still need it."


def repair_orphan_tool_calls(messages: list[Any]) -> list[Any]:
    """A turn cancelled mid-tool (Stop, dropped connection) leaves an AI message whose tool calls were never answered.
    Providers reject that history, so answer each orphan with a synthetic ToolMessage right after its AI message."""
    out: list[Any] = []
    pending: dict[str, str] = {}

    def flush() -> None:
        for cid, name in pending.items():
            out.append(ToolMessage(content=CANCELLED_NOTE, tool_call_id=cid, name=name))
        pending.clear()

    for m in messages:
        if isinstance(m, ToolMessage):
            pending.pop(m.tool_call_id, None)
            out.append(m)
            continue
        flush()
        out.append(m)
        if isinstance(m, AIMessage) and m.tool_calls:
            pending = {tc["id"]: tc["name"] for tc in m.tool_calls}
    if pending and not (out and isinstance(out[-1], AIMessage)):
        flush()   # trailing orphans only matter once something follows them; the live turn's own calls stay as they are
    return out


def user_cost_note(a: dict[str, Any] | None) -> str:
    """Cost assumptions the user set (on the what-if card or by asking): the model must use them, not the defaults."""
    if not a:
        return ""
    bits = [f"{r} rate {v:g}/h" for r, v in (a.get("role_rates") or {}).items()]
    bits += [f"{k} {v:g} min" for k, v in (a.get("handling_minutes") or {}).items()]
    bits += [f"{k} handled by {v}" for k, v in (a.get("activity_roles") or {}).items()]
    if a.get("exception_rate") is not None:
        bits.append(f"exception rate {a['exception_rate'] * 100:g}%")
    return ("# Cost assumptions set by the user\n" + "; ".join(bits) + ". `cost_model` already applies them; "
            "use these numbers when you quote costs.") if bits else ""


def _arg_error(e: ValidationError) -> str:
    return "; ".join(f"{'.'.join(str(x) for x in err['loc']) or '(arguments)'}: {err['msg']}" for err in e.errors())[:300]


def make_nodes(deps: Deps, model_factory: Callable[[], BaseChatModel] | None = None, profile: ModelProfile | None = None):
    profile = profile or get_profile()
    schemas = [t.openai_schema() for t in TOOLS]

    def turn_init(state: dict[str, Any]) -> dict[str, Any]:
        msgs = state.get("messages") or []
        if msgs and isinstance(msgs[-1], HumanMessage):
            return {"turn": new_turn()}
        return {}

    async def root(state: dict[str, Any]) -> dict[str, Any]:
        emit = _writer()
        turn = dict(state.get("turn") or new_turn())
        rt = deps.runtimes[state["dataset_id"]]
        sys_text = SYSTEM + "\n\n" + dataset_block(rt.cfg, rt.tax)
        user_costs = user_cost_note(state.get("cost_assumptions"))
        if user_costs:
            sys_text += "\n\n" + user_costs
        limited = bool(turn.get("limit_hit"))
        if limited:
            sys_text += "\n\n" + BUDGET_NOTE
        if profile.cache_breakpoints:
            sys_msg = SystemMessage(content=[{"type": "text", "text": sys_text, "cache_control": {"type": "ephemeral"}}])
        else:
            sys_msg = SystemMessage(content=sys_text)
        model = (model_factory or get_model)()
        if not limited:
            model = model.bind_tools(schemas, parallel_tool_calls=False) if _accepts_parallel(model) else model.bind_tools(schemas)
        messages = [sys_msg] + compact_history(repair_orphan_tool_calls(list(state["messages"])))

        emit({"type": "start-step"})
        full: AIMessageChunk | None = None
        text_id: str | None = None
        text_open = False
        n_text = 0
        started: dict[int, str] = {}
        raw_args: dict[int, str] = {}     # streamed argument text per call index, in order of first appearance
        async for chunk in model.astream(messages):
            full = chunk if full is None else full + chunk
            c = chunk.content
            if isinstance(c, list):
                c = "".join(b.get("text", "") for b in c if isinstance(b, dict))
            if c:
                if not text_open:
                    n_text += 1
                    text_id = f"t_{n_text}"
                    emit({"type": "text-start", "id": text_id})
                    text_open = True
                emit({"type": "text-delta", "id": text_id, "delta": c})
            for tc in (chunk.tool_call_chunks or []) if not limited else []:
                idx = tc.get("index") or 0
                if text_open:
                    emit({"type": "text-end", "id": text_id})
                    text_open = False
                if tc.get("name") and idx not in started:
                    started[idx] = tc.get("id") or f"call_{uuid.uuid4().hex[:8]}"
                    emit({"type": "tool-input-start", "toolCallId": started[idx], "toolName": tc["name"]})
                if tc.get("args"):
                    raw_args[idx] = raw_args.get(idx, "") + tc["args"]
                if tc.get("args") and idx in started:
                    emit({"type": "tool-input-delta", "toolCallId": started[idx], "inputTextDelta": tc["args"]})
        if text_open:
            emit({"type": "text-end", "id": text_id})
        if full is None:
            full = AIMessageChunk(content="")
        calls = []
        order = list(raw_args)
        for i, tc in enumerate(full.tool_calls if not limited else []):
            cid = tc.get("id") or started.get(i) or f"call_{uuid.uuid4().hex[:8]}"
            raw = raw_args.get(order[i], "") if i < len(order) else ""
            args = _checked_args(tc["name"], raw, tc["args"], turn)
            calls.append({"name": tc["name"], "args": args, "id": cid, "type": "tool_call"})
            emit({"type": "tool-input-available", "toolCallId": cid, "toolName": tc["name"], "input": args})
        emit({"type": "finish-step"})
        usage = full.usage_metadata or {}
        turn["llm_calls"] += 1
        turn["input_tokens"] += int(usage.get("input_tokens", 0) or 0)
        turn["output_tokens"] += int(usage.get("output_tokens", 0) or 0)
        turn["cost_usd"] = round(turn["cost_usd"] + price(usage, profile), 6)
        text = full.content if isinstance(full.content, str) else "".join(b.get("text", "") for b in full.content if isinstance(b, dict))
        if limited and not text.strip():
            text = "I reached the step limit for this question before I could finish. Please ask a narrower question."
            emit({"type": "text-start", "id": "t_limit"})
            emit({"type": "text-delta", "id": "t_limit", "delta": text})
            emit({"type": "text-end", "id": "t_limit"})
        ai = AIMessage(content=text, tool_calls=calls, usage_metadata=usage or None, id=str(uuid.uuid4()))
        return {"messages": [ai], "turn": turn}

    async def tools(state: dict[str, Any], config: RunnableConfig) -> dict[str, Any]:
        emit = _writer()
        turn = dict(state["turn"])
        last = state["messages"][-1]
        ctx = ToolContext(deps, state["dataset_id"], config.get("configurable", {}).get("thread_id", "th_local"), turn,
                          state.get("cost_assumptions"), list(state.get("todos") or []), emit)
        out_msgs: list[ToolMessage] = []
        update: dict[str, Any] = {}
        for call in last.tool_calls:
            cid, name, args = call["id"], call["name"], call["args"]
            ctx.tool_call_id = cid
            turn["tool_calls"] += 1
            if turn["tool_calls"] > MAX_TOOL_CALLS:
                turn["limit_hit"] = "tool_calls"
                text = "Budget reached: no more tool calls this question. Answer now with what you have."
                emit({"type": "tool-output-error", "toolCallId": cid, "errorText": "Skipped: the tool-call budget for this question was reached."})
                out_msgs.append(ToolMessage(content=text, tool_call_id=cid, name=name))
                continue
            spec = BY_NAME.get(name)
            if spec is None:
                text = f"Unknown tool '{name}'. Available: {', '.join(BY_NAME)}."
                emit({"type": "tool-output-error", "toolCallId": cid, "errorText": text})
                out_msgs.append(ToolMessage(content=text, tool_call_id=cid, name=name))
                continue
            if spec.repair is not None:
                fix = spec.repair(args)
                if fix.problem:
                    bump(turn, "arg_errors")
                    text = (f"Your {name} arguments were malformed: {fix.problem} Resend them as one JSON object with each value "
                            "in its own key (`query` holds the SQL text only). This attempt did not use your query budget.")
                    emit({"type": "tool-output-error", "toolCallId": cid, "errorText": f"Malformed arguments: {fix.problem}"})
                    out_msgs.append(ToolMessage(content=text, tool_call_id=cid, name=name))
                    continue
                args = fix.args
            try:
                args = spec.args_model.model_validate(args if isinstance(args, dict) else {}).model_dump(exclude_unset=True)
            except ValidationError as e:
                bump(turn, "arg_errors")
                text = f"Invalid {name} arguments: {_arg_error(e)}. Fix them and call {name} again."
                emit({"type": "tool-output-error", "toolCallId": cid, "errorText": text[:200]})
                out_msgs.append(ToolMessage(content=text, tool_call_id=cid, name=name))
                continue
            try:
                res = await spec.fn(ctx, **args)
            except Exception as e:  # noqa: BLE001 - tools never raise to the graph
                text = f"Tool '{name}' failed internally ({type(e).__name__}). Try a different approach or explain the limitation."
                emit({"type": "tool-output-error", "toolCallId": cid, "errorText": f"{type(e).__name__}: {str(e)[:160]}"})
                out_msgs.append(ToolMessage(content=text, tool_call_id=cid, name=name))
                continue
            if res.artifact is not None:
                emit({"type": "tool-output-available", "toolCallId": cid, "output": res.artifact})
            else:
                emit({"type": "tool-output-error", "toolCallId": cid, "errorText": res.content[:200]})
            out_msgs.append(ToolMessage(content=res.content, tool_call_id=cid, name=name, artifact=res.artifact))
            for k, v in res.state_update.items():
                update[k] = v
                if k == "todos":
                    ctx.todos = v
                if k == "cost_assumptions":
                    ctx.cost_assumptions = v
        return {"messages": out_msgs, "turn": turn, **update}

    return turn_init, root, tools


def _checked_args(name: str, raw: str, lenient: dict[str, Any], turn: dict[str, Any]) -> dict[str, Any]:
    """Prefer a strict parse of the streamed text over LangChain's lenient one; log (never silently accept) text
    that is not strict JSON, and apply the tool's bounded repair. The raw text is logged so we can see what the
    provider actually sent."""
    args = lenient
    if raw.strip():
        strict = parse_strict(raw)
        if strict is None:
            bump(turn, "arg_parse_failures")
            log.warning("tool %s: streamed arguments are not strict JSON (%d chars): %r", name, len(raw), raw[:RAW_LOG_CHARS])
        else:
            args = strict
    spec = BY_NAME.get(name)
    if spec is not None and spec.repair is not None:
        fix = spec.repair(args)
        if fix.notes:
            bump(turn, "arg_repairs")
            log.warning("tool %s: repaired arguments (%s); raw=%r", name, "; ".join(fix.notes),
                        (raw or json.dumps(lenient))[:RAW_LOG_CHARS])
            args = fix.args
        elif fix.problem:
            log.warning("tool %s: unusable arguments (%s); raw=%r", name, fix.problem, (raw or json.dumps(lenient))[:RAW_LOG_CHARS])
    return args


def _accepts_parallel(model: BaseChatModel) -> bool:
    return type(model).__name__ == "ChatOpenAI"
