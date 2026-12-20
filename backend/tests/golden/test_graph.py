"""The agent loop with a scripted model: no network, no spend."""
import pytest
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import MemorySaver

from observe.graph.build import RECURSION_LIMIT, build_graph
from observe.llm import ModelProfile
from observe.runtime import build_local_deps
from observe.testing import ScriptedChatModel, call, raw_call, say
from observe.tools.base import MAX_TOOL_CALLS

pytestmark = pytest.mark.golden
PROFILE = ModelProfile(slug="test/model", price_in_per_m=1.0, price_out_per_m=2.0)


@pytest.fixture(scope="module")
def deps(tmp_path_factory):
    from observe.datasets.prepare import prepare_dataset

    out = tmp_path_factory.mktemp("om_graph")
    prepare_dataset("om", out_dir=out)
    return build_local_deps(["om"], out / "results.sqlite", {"om": out})


async def run(graph, text, thread="th_g1"):
    events = []
    cfg = {"configurable": {"thread_id": thread}, "recursion_limit": RECURSION_LIMIT}
    async for ev in graph.astream({"messages": [HumanMessage(text)], "dataset_id": "om"}, cfg, stream_mode="custom"):
        events.append(ev)
    state = await graph.aget_state(cfg)
    return events, state.values


def types(events):
    return [e["type"] for e in events]


async def test_tool_call_then_final_text_streams_in_contract_order(deps):
    model = ScriptedChatModel([
        call("run_analysis", {"analysis": "bottlenecks", "object_type": "orders"}, "call_1"),
        say("Orders wait longest before the first payment reminder."),
    ])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    events, state = await run(g, "Where do orders wait?")
    seq = types(events)
    assert seq[0] == "start-step" and seq.count("start-step") == 2 and seq.count("finish-step") == 2
    i_start = seq.index("tool-input-start")
    assert seq[i_start:i_start + 4] == ["tool-input-start", "tool-input-delta", "tool-input-delta", "tool-input-available"]
    assert "data-status" in seq and seq.index("data-status") > seq.index("tool-input-available")
    out = next(e for e in events if e["type"] == "tool-output-available")
    assert out["toolCallId"] == "call_1" and out["output"]["kind"] == "analysis"
    assert seq.index("tool-output-available") < seq.index("text-start")
    text = "".join(e["delta"] for e in events if e["type"] == "text-delta")
    assert text.strip() == "Orders wait longest before the first payment reminder."
    assert state["turn"]["llm_calls"] == 2 and state["turn"]["tool_calls"] == 1
    assert model.seen[0]["tools_bound"] is True
    assert state["turn"]["cost_usd"] == pytest.approx((1500 + 1200) * 1e-6 + (60 + 80) * 2e-6)


async def test_tool_message_carries_text_for_the_model_and_artifact_for_the_ui(deps):
    model = ScriptedChatModel([call("get_schema", {"section": "activities"}, "c1"), say("done")])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    _, state = await run(g, "what activities?")
    tm = [m for m in state["messages"] if m.type == "tool"][0]
    assert "`pay order`" in tm.content and tm.artifact["kind"] == "schema"
    # the model's second call saw the tool text, not the artifact
    assert "`pay order`" in model.seen[1]["messages"][-1].content


async def test_hard_tool_call_cap_unbinds_tools_and_forces_an_answer(deps):
    steps = [call("get_schema", {"section": "overview"}, f"c{i}") for i in range(MAX_TOOL_CALLS + 1)] + [say("Here is what I have.")]
    model = ScriptedChatModel(steps)
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    events, state = await run(g, "loop forever")
    assert state["turn"]["limit_hit"] == "tool_calls"
    assert any(e["type"] == "tool-output-error" and "budget" in e["errorText"].lower() for e in events)
    # the final LLM call had no tools bound, and the text arrived
    assert model.seen[-1]["tools_bound"] is False
    assert "Here is what I have." in "".join(e.get("delta", "") for e in events if e["type"] == "text-delta")
    assert state["turn"]["tool_calls"] == MAX_TOOL_CALLS + 1


async def test_budget_resets_on_the_next_human_message_and_history_persists(deps):
    model = ScriptedChatModel([call("get_schema", {}, "a1"), say("first answer"), say("second answer")])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    _, s1 = await run(g, "q1", "th_g2")
    assert s1["turn"]["tool_calls"] == 1
    _, s2 = await run(g, "q2", "th_g2")
    assert s2["turn"]["tool_calls"] == 0 and s2["turn"]["llm_calls"] == 1
    assert [m.type for m in s2["messages"]][:3] == ["human", "ai", "tool"] and s2["messages"][-1].content == "second answer"
    # the old tool result is compacted in what the model sees on turn two
    old_tool = [m for m in model.seen[-1]["messages"] if m.type == "tool"][0]
    assert "compacted" in old_tool.content and len(old_tool.content) < 700


async def test_sql_error_goes_back_to_the_model_which_retries(deps):
    model = ScriptedChatModel([
        call("run_sql", {"query": "select actvity from events", "purpose": "typo"}, "s1"),
        call("run_sql", {"query": "select count(*) as n from events", "purpose": "count"}, "s2"),
        say("There are 21,008 events."),
    ])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    events, state = await run(g, "how many events?")
    outs = [e for e in events if e["type"] == "tool-output-available"]
    assert [o["output"]["status"] for o in outs] == ["error", "ok"]
    assert "Hint:" in model.seen[1]["messages"][-1].content


async def test_todo_and_cost_assumptions_are_persisted_in_state(deps):
    model = ScriptedChatModel([
        call("todo_write", {"todos": [{"id": "1", "content": "Plan", "status": "in_progress"}]}, "t1"),
        call("cost_model", {"action": "set", "exception_rate": 0.3}, "t2"),
        say("ok"),
    ])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    events, state = await run(g, "plan")
    assert state["todos"][0]["id"] == "1" and state["cost_assumptions"] == {"exception_rate": 0.3}
    assert any(e["type"] == "data-todos" and e["id"] == "todos" for e in events)


async def test_unknown_tool_and_bad_arguments_are_tool_messages_not_crashes(deps):
    model = ScriptedChatModel([call("delete_everything", {}, "u1"), call("run_analysis", {"analysis": "nonsense"}, "u2"), say("ok")])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    events, state = await run(g, "go")
    tms = [m for m in state["messages"] if m.type == "tool"]
    assert "Unknown tool" in tms[0].content and tms[1].content
    assert types(events).count("tool-output-error") >= 1


async def test_swallowed_purpose_is_repaired_before_the_tool_runs_and_in_history(deps):
    bad = {"query": 'select count(*) as n from events" purpose="count events"'}
    model = ScriptedChatModel([call("run_sql", bad, "r1"), say("done")])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    events, state = await run(g, "count", thread="th_rep1")
    fixed = {"query": "select count(*) as n from events", "purpose": "count events"}
    ai = [m for m in state["messages"] if m.type == "ai" and m.tool_calls][0]
    assert ai.tool_calls[0]["args"] == fixed
    assert next(e for e in events if e["type"] == "tool-input-available")["input"] == fixed
    out = next(e for e in events if e["type"] == "tool-output-available")["output"]
    assert out["status"] == "ok" and out["purpose"] == "count events"
    assert state["turn"]["arg_repairs"] == 1 and state["turn"]["run_sql_calls"] == 1


async def test_unrepairable_arguments_are_refused_without_spending_the_sql_budget(deps):
    model = ScriptedChatModel([call("run_sql", {"purpose": "x", "query": "select 'abc from events"}, "r2"), say("done")])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    events, state = await run(g, "count", thread="th_rep2")
    tm = [m for m in state["messages"] if m.type == "tool"][0]
    assert "malformed" in tm.content and "did not use" in tm.content
    assert state["turn"]["run_sql_calls"] == 0 and state["turn"]["consecutive_sql_failures"] == 0
    assert state["turn"]["arg_errors"] == 1
    assert any(e["type"] == "tool-output-error" and "Malformed" in e["errorText"] for e in events)


async def test_non_strict_streamed_arguments_are_logged_with_the_raw_text(deps, caplog):
    raw = '{"purpose": "count", "query": "select count(*) as n from events"'      # closing brace never sent
    model = ScriptedChatModel([raw_call("run_sql", raw, "r3"), say("done")])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    with caplog.at_level("WARNING", logger="observe.graph"):
        events, state = await run(g, "count", thread="th_rep3")
    assert state["turn"]["arg_parse_failures"] == 1
    assert any("not strict JSON" in r.getMessage() and "select count(*)" in r.getMessage() for r in caplog.records)
    assert next(e for e in events if e["type"] == "tool-output-available")["output"]["status"] == "ok"


def _valid_sequence(messages) -> bool:
    """Every AI tool call is answered by a ToolMessage before the next human/AI message."""
    pending: set[str] = set()
    for m in messages:
        if m.type == "tool":
            pending.discard(m.tool_call_id)
            continue
        if pending:
            return False
        if m.type == "ai":
            pending = {tc["id"] for tc in m.tool_calls}
    return not pending


async def test_a_turn_cancelled_inside_a_tool_leaves_the_thread_usable(deps, monkeypatch):
    import asyncio

    from observe.tools import registry

    started = asyncio.Event()

    async def hang(ctx, **kw):
        started.set()
        await asyncio.sleep(3600)

    monkeypatch.setattr(registry.BY_NAME["get_schema"], "fn", hang)
    model = ScriptedChatModel([call("get_schema", {"section": "overview"}, "c_orphan"), say("Fresh answer.")])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    task = asyncio.create_task(run(g, "first question", thread="th_cancel"))
    await asyncio.wait_for(started.wait(), 5)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    events, _ = await run(g, "second question", thread="th_cancel")
    sent = model.seen[-1]["messages"]
    assert _valid_sequence([m for m in sent if m.type != "system"])
    orphan = [m for m in sent if m.type == "tool" and m.tool_call_id == "c_orphan"]
    assert orphan and "cancel" in orphan[0].content.lower()
    assert "Fresh answer." in "".join(e.get("delta", "") for e in events if e["type"] == "text-delta")


async def test_missing_or_invalid_tool_arguments_get_a_field_level_message(deps):
    model = ScriptedChatModel([
        call("run_analysis", {"object_type": "orders"}, "c1"),
        call("run_analysis", {"analysis": "magic"}, "c2"),
        say("ok"),
    ])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    _, state = await run(g, "bad args", thread="th_args")
    tms = {m.tool_call_id: m.content for m in state["messages"] if m.type == "tool"}
    assert "analysis" in tms["c1"] and "internally" not in tms["c1"]
    assert "analysis" in tms["c2"] and "internally" not in tms["c2"]


async def test_runner_retry_replaces_the_failed_question_in_the_model_history(deps):
    from observe.api.runner import AgentRunner

    def boom(messages):
        raise RuntimeError("provider down")

    model = ScriptedChatModel([boom, say("Second try worked.")])
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    r = AgentRunner(g)
    first = [e async for e in r.stream_turn("th_retry", "om", "Where do orders wait?")]
    assert any(e["type"] == "error" for e in first)
    second = [e async for e in r.stream_turn("th_retry", "om", "Where do orders wait?", retry=True)]
    humans = [m for m in model.seen[-1]["messages"] if m.type == "human"]
    assert [h.content for h in humans] == ["Where do orders wait?"]
    assert "Second try worked." in "".join(e.get("delta", "") for e in second if e["type"] == "text-delta")
