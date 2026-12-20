"""The `pm4py` tool against the real pm4py MCP server (slow: spawns the subprocess)."""
import pytest
import pytest_asyncio

from observe.mcp.handles import HandleManager
from observe.mcp.supervisor import McpSupervisor, default_specs
from observe.tools.base import Deps, ToolContext
from observe.tools.pm4py import pm4py
from observe.runtime import build_local_runtime
from observe.results.store import ResultStore

pytestmark = [pytest.mark.slow, pytest.mark.asyncio(loop_scope="module")]


@pytest_asyncio.fixture(scope="module", loop_scope="module")
async def ctx(tmp_path_factory):
    sup = McpSupervisor(default_specs(["om"]))
    await sup.start(eager=["pm4py"])
    handles = HandleManager(sup)
    rt = build_local_runtime("om")
    rt.pm4py = handles
    store = ResultStore(tmp_path_factory.mktemp("s") / "r.sqlite")
    yield ToolContext(Deps({"om": rt}, store), "om", "th_t"), handles
    await sup.stop()


@pytest.fixture(autouse=True)
def _fresh_turn(ctx):
    ctx[0].turn["pm4py_calls"] = 0


async def test_discover_then_abstract_with_the_log_filled_in(ctx):
    c, _ = ctx
    r = await pm4py(c, "discover_dfg", {})
    assert not r.is_error and "dfg_id" in r.content and r.artifact["kind"] == "pm4py"
    t = await pm4py(c, "abstract_dfg", {"include_performance": True})
    assert not t.is_error and "package delivered -> payment reminder" in t.content and "seconds" in t.content


async def test_case_notion_selects_the_log(ctx):
    c, _ = ctx
    items = await pm4py(c, "describe_log", {}, "items")
    orders = await pm4py(c, "describe_log", {}, "orders")
    assert '"num_cases": 7659' in items.content and '"num_cases": 2000' in orders.content


async def test_resource_tools_work_despite_missing_resources(ctx):
    c, _ = ctx
    r = await pm4py(c, "discover_handover_network", {})
    assert not r.is_error, r.content


async def test_one_discover_call_returns_the_readable_insight_on_the_real_server(ctx):
    c, _ = ctx
    net = await pm4py(c, "discover_handover_network", {})
    assert not net.is_error and "Social network with" in net.content and "(unassigned) ->" not in net.content
    tp = await pm4py(c, "discover_temporal_profile", {})
    assert not tp.is_error and "AVG:" in tp.content and " d " in tp.content
    oc = await pm4py(c, "abstract_ocdfg", {"ocdfg_id": "ocdfg-from-an-earlier-call"})
    assert not oc.is_error, oc.content


async def test_object_centric_tools_get_the_datasets_ocel(ctx):
    c, _ = ctx
    r = await pm4py(c, "describe_ocel", {})
    assert not r.is_error and '"num_object_types": 6' in r.content and r.artifact["caseType"] is None


async def test_bad_calls_come_back_as_instructions_not_crashes(ctx):
    c, _ = ctx
    assert "Unknown pm4py tool" in (await pm4py(c, "visualize_dfg", {})).content
    assert "petri_id" in (await pm4py(c, "conformance_token_replay", {})).content
    assert "Unknown case_type" in (await pm4py(c, "describe_log", {}, "nonsense")).content
    gone = await pm4py(c, "abstract_petri_net", {"petri_id": "pn-nope"})
    assert gone.is_error and "run the discover_* step again" in gone.content


async def test_expired_log_handle_is_reloaded_transparently(ctx):
    c, h = ctx
    await pm4py(c, "describe_log", {})
    h._cache[("om", "items")] = "log-doesnotexist"
    r = await pm4py(c, "describe_log", {})
    assert not r.is_error and '"num_cases": 7659' in r.content


async def test_pm4py_has_no_per_question_call_limit(ctx):
    c, _ = ctx
    c.turn["pm4py_calls"] = 50
    r = await pm4py(c, "describe_log", {})
    assert "budget" not in r.content
    c.turn["pm4py_calls"] = 0
