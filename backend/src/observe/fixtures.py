"""Fixture turns for the shared contract tests: the *real* graph + tools, driven by a scripted model on prepared OM.

`python -m observe.fixtures` rewrites contracts/fixtures/*.jsonl and contracts/schemas/*.json."""
from __future__ import annotations

import asyncio
import json
import re
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Any

from langgraph.checkpoint.memory import MemorySaver

from observe.api.runner import AgentRunner
from observe.charts.spec import ChartBlock, ChartSpec
from observe.graph.build import build_graph
from observe.llm import ModelProfile
from observe.runtime import build_local_deps
from observe.testing import ScriptedChatModel, call, say

REPO = Path(__file__).resolve().parents[3]
FIXTURE_DIR = REPO / "contracts" / "fixtures"
SCHEMA_DIR = REPO / "contracts" / "schemas"
PROFILE = ModelProfile(slug="anthropic/claude-haiku-5.5", price_in_per_m=0.10, price_out_per_m=0.50)


def _provider_down(messages):  # noqa: ARG001
    import httpx
    import openai

    raise openai.APIConnectionError(request=httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions"))


def scenarios() -> dict[str, tuple[str, list[Any], dict[str, Any]]]:
    """name -> (user text, scripted steps, options)"""
    return {
        "bottleneck_turn": ("Where do orders wait the longest?", [
            call("todo_write", {"todos": [{"id": "1", "content": "Find the longest waits", "status": "in_progress"},
                                          {"id": "2", "content": "Explain the business cause", "status": "pending"}]}, "call_0",
                 text="I'll measure the waits between steps for orders."),
            call("run_analysis", {"analysis": "bottlenecks", "object_type": "orders", "params": {"top_k": 8, "min_support": 30}}, "call_1"),
            say("Orders wait longest between confirmation and the first payment reminder: about 20 days across 443 orders. "
                "That wait is the payment term plus the time the team takes to chase; it is the clearest candidate for automated dunning."),
        ], {}),
        "sql_retry_turn": ("How many events does each activity have?", [
            call("run_sql", {"query": "select actvity, count(*) as n from events group by all", "purpose": "Count events per activity"}, "call_1"),
            call("run_sql", {"query": "select activity, count(*) as n from events group by all order by n desc, activity", "purpose": "Count events per activity"}, "call_2"),
            call("render_chart", {"type": "hbar", "title": "Events per activity", "resultId": "$LAST_RESULT", "xKey": "activity",
                                  "series": [{"key": "n", "label": "Events"}], "caption": "All events in the log, by activity."}, "call_3"),
            say("Picking items is the most frequent step with 7,659 events, one per item; the order-level steps each happen 2,000 times."),
        ], {}),
        "empty_and_invalid": ("Any long waits with at least a million observations?", [
            call("run_analysis", {"analysis": "bottlenecks", "object_type": "orders", "params": {"min_support": 1000000}}, "call_1"),
            call("run_sql", {"query": "select activity, count(*) as n from events group by all order by activity", "purpose": "Events per activity"}, "call_2"),
            call("render_chart", {"type": "bar", "title": "Cost per activity", "resultId": "$LAST_RESULT", "xKey": "activity",
                                  "series": [{"key": "cost", "label": "Cost"}]}, "call_3"),
            say("No step pair has a million observations, so there is nothing to rank; I could not chart cost because the log has no cost column."),
        ], {}),
        "budget_limit": ("Look at everything", [
            call("get_schema", {"section": "overview"}, "call_1"),
            call("get_schema", {"section": "tables"}, "call_2"),
            call("get_schema", {"section": "activities"}, "call_3"),
            call("get_schema", {"section": "attributes"}, "call_4"),
            say("I ran out of steps before finishing. What I saw: the dataset has orders, items and packages; ask a narrower question to go deeper."),
        ], {"max_tool_calls": 3}),
        "provider_error": ("What is the deviation rate?", [
            _provider_down,
        ], {}),
        "gallery_turn": ("Give me a tour of the process.", [
            call("get_schema", {"section": "overview"}, "call_1"),
            call("run_analysis", {"analysis": "overview"}, "call_2"),
            call("run_analysis", {"analysis": "variants"}, "call_3"),
            call("run_analysis", {"analysis": "activity_frequency"}, "call_4"),
            call("run_analysis", {"analysis": "throughput"}, "call_5"),
            call("run_analysis", {"analysis": "durations"}, "call_6"),
            call("run_analysis", {"analysis": "rework", "object_type": "orders"}, "call_7"),
            call("run_analysis", {"analysis": "resources"}, "call_8"),
            call("cost_model", {"action": "estimate", "object_type": "orders", "automate_activities": ["payment reminder"]}, "call_9"),
            say("Most items (84.5%) leave the standard path; reminders are the main workaround, and sales and warehouse staff carry the load."),
        ], {}),
    }


def normalize(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Mask run-specific ids so two runs compare equal."""
    text = json.dumps(events, ensure_ascii=False)
    ids: dict[str, str] = {}

    def rid(m: re.Match) -> str:
        return ids.setdefault(m.group(0), f"r_{len(ids):010x}")

    text = re.sub(r"r_[0-9a-f]{10}", rid, text)
    text = re.sub(r"msg_a_[0-9a-f]{10}", "msg_a_01", text)
    text = re.sub(r'"elapsedMs": ?\d+', '"elapsedMs":0', text)
    return json.loads(text)


_IDS = iter(range(1, 1_000_000))


async def run_scenario(name: str, deps: Any) -> list[dict[str, Any]]:
    from observe.graph import nodes

    user, steps, opts = scenarios()[name]
    state: dict[str, str] = {}

    def wrap(step: Any) -> Any:
        if callable(step):
            return step

        def fn(msgs: list[Any]) -> Any:
            if "$LAST_RESULT" in json.dumps(step.tool_calls):
                last = None
                for m in msgs:
                    mm = re.findall(r"resultId=(r_[0-9a-f]{10})", m.content if isinstance(m.content, str) else "")
                    last = mm[-1] if mm else last
                s2 = step.model_copy(deep=True)
                for tc in s2.tool_calls:
                    if tc["args"].get("resultId") == "$LAST_RESULT":
                        tc["args"]["resultId"] = last or "r_0000000000"
                return s2
            return step

        return fn

    model = ScriptedChatModel([wrap(s) for s in steps])
    from observe.results import store as rstore

    real_token = rstore.secrets.token_hex
    rstore.secrets.token_hex = lambda n=5: f"{next(_IDS):010x}"[: 2 * n]  # unique but reproducible resultIds
    old = nodes.MAX_TOOL_CALLS
    nodes.MAX_TOOL_CALLS = opts.get("max_tool_calls", old)
    try:
        g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
        events = [ev async for ev in AgentRunner(g).stream_turn(f"th_fx_{name}", "om", user)]
    finally:
        nodes.MAX_TOOL_CALLS = old
        rstore.secrets.token_hex = real_token
    return events


def build_deps(workdir: Path | None = None):
    from observe.datasets.prepare import prepare_dataset

    wd = Path(workdir or tempfile.mkdtemp(prefix="fx_"))
    prepare_dataset("om", out_dir=wd / "om")
    return build_local_deps(["om"], wd / "results.sqlite", {"om": wd / "om"})


def write_all() -> None:
    import os

    os.environ["OPENROUTER_MODEL"] = "anthropic/claude-haiku-5.5"
    deps = build_deps()
    FIXTURE_DIR.mkdir(parents=True, exist_ok=True)
    SCHEMA_DIR.mkdir(parents=True, exist_ok=True)
    for name in scenarios():
        events = normalize(asyncio.run(run_scenario(name, deps)))
        (FIXTURE_DIR / f"{name}.jsonl").write_text("\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in events) + "\n")
        print(f"{name}: {len(events)} events")
    (SCHEMA_DIR / "chart_spec.json").write_text(json.dumps(ChartSpec.model_json_schema(), indent=1))
    (SCHEMA_DIR / "chart_block.json").write_text(json.dumps(ChartBlock.model_json_schema(), indent=1))


if __name__ == "__main__":
    write_all()
