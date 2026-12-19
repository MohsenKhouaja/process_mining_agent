"""Tool-level tests on prepared OM through a local read-only DuckDB (same SQL text the MCP receives)."""
import pytest

from observe.runtime import build_local_deps
from observe.tools.analysis import run_analysis
from observe.tools.base import MAX_RUN_SQL, ToolContext, new_turn
from observe.tools.chart import render_chart
from observe.tools.cost import cost_model
from observe.tools.schema import get_schema
from observe.tools.sql import run_sql
from observe.tools.todo import todo_write

pytestmark = pytest.mark.golden


@pytest.fixture(scope="module")
def deps(tmp_path_factory):
    from observe.datasets.prepare import prepare_dataset

    out = tmp_path_factory.mktemp("om_tools")
    prepare_dataset("om", out_dir=out)
    return build_local_deps(["om"], out / "results.sqlite", {"om": out})


@pytest.fixture
def ctx(deps):
    events = []
    c = ToolContext(deps, "om", "th_test", new_turn(), emit=events.append, tool_call_id="call_1")
    c.events = events  # type: ignore[attr-defined]
    return c


async def test_get_schema_lists_exact_activity_names_and_money_warning(ctx):
    r = await get_schema(ctx, "overview")
    assert "`pay order`" in r.content and "orders_current" in r.content and "distinct objects" in r.content
    assert r.artifact["kind"] == "schema" and "11 activities" in r.artifact["summary"]
    assert (await get_schema(ctx, "activities")).content.startswith("## Activities")


async def test_run_sql_success_stores_rows_and_returns_preview_and_artifact(ctx, deps):
    r = await run_sql(ctx, "select activity, count(*) as n from events group by all order by n desc", "Count events per activity")
    a = r.artifact
    assert a["kind"] == "sql" and a["status"] == "ok" and a["rowCount"] == 11 and a["total"] == 11
    assert a["query"].rstrip().endswith("LIMIT 500") and a["preview"][0]["activity"] == "pick item"
    assert a["columns"][1] == {"key": "n", "type": "BIGINT"}
    assert f"resultId={a['resultId']}" in r.content and "showing 11 of 11 rows" in r.content
    assert deps.store.get("th_test", a["resultId"]).total == 11
    assert [e["data"]["phase"] for e in ctx.events] == ["validating_sql", "explaining_sql", "running_sql"]


async def test_run_sql_explain_error_is_located_and_retryable(ctx):
    r = await run_sql(ctx, "select actvity from events", "typo")
    assert r.is_error and r.artifact["status"] == "error"
    assert r.artifact["error"]["kind"] == "retryable" and r.artifact["error"]["stage"] == "explain"
    assert "Hint:" in r.content and "fix the query" in r.content.lower()


async def test_identical_failing_sql_is_refused_after_three_tries(ctx):
    for _ in range(3):
        await run_sql(ctx, "select nope from events", "x")
    r = await run_sql(ctx, "select  nope  from events;", "x")
    assert "failed 3 times" in r.content


async def test_empty_result_is_a_valid_answer_not_an_error(ctx):
    r = await run_sql(ctx, "select * from events where activity = 'does not exist'", "none")
    assert r.artifact["status"] == "empty" and not r.is_error and "valid answer" in r.content
    assert "<ocel_warnings>" in r.content and "does not exist" in r.content


async def test_wrong_case_activity_gets_a_warning_with_the_exact_spelling(ctx):
    r = await run_sql(ctx, "select count(*) from events where activity = 'Pay Order'", "case")
    assert "<ocel_warnings>" in r.content and "'pay order'" in r.content and r.artifact["warnings"]


async def test_capped_result_reports_the_true_total(ctx):
    r = await run_sql(ctx, "select * from event_objects", "all links")
    a = r.artifact
    assert a["rowCount"] == 500 and a["total"] == 147463 and a["totalIsLowerBound"] is False
    assert "showing" in r.content and "of 147463 rows" in r.content


async def test_non_select_is_rejected_before_it_reaches_duckdb(ctx):
    r = await run_sql(ctx, "drop table events", "bad")
    assert r.is_error and r.artifact["error"]["stage"] == "structure"


async def test_per_turn_run_sql_cap_sets_limit_hit(ctx):
    for i in range(MAX_RUN_SQL):
        await run_sql(ctx, f"select {i}", "q")
    r = await run_sql(ctx, "select 99", "q")
    assert ctx.turn["limit_hit"] == "run_sql" and "Budget reached" in r.content


async def test_run_analysis_returns_stored_blocks_and_tells_the_model_not_to_repeat_them(ctx, deps):
    r = await run_analysis(ctx, "bottlenecks", "orders", {"top_k": 5})
    a = r.artifact
    assert a["kind"] == "analysis" and a["objectType"] == "orders" and a["unitLabel"] == "per order" and a["engine"] == "sql"
    b = a["blocks"][0]
    assert b["status"] == "ok" and b["spec"]["type"] == "hbar" and b["spec"]["resultId"].startswith("r_") and b["overflow"] is None
    assert deps.store.get("th_test", b["spec"]["resultId"]).columns == ["transition", "days", "n"]
    assert "already shown" in r.content and b["spec"]["resultId"] in r.content


async def test_run_analysis_bad_case_type_is_a_model_visible_error(ctx):
    r = await run_analysis(ctx, "variants", "customers")
    assert r.is_error and "not a case notion" in r.content


async def test_render_chart_over_a_sql_result(ctx):
    s = await run_sql(ctx, "select activity, count(*) as n from events group by all order by n desc", "events per activity")
    rid = s.artifact["resultId"]
    r = await render_chart(ctx, type="hbar", title="Events per activity", resultId=rid, xKey="activity", series=[{"key": "n", "label": "Events"}])
    assert not r.is_error and r.artifact["block"]["status"] == "ok" and len(r.artifact["block"]["data"]) == 11
    bad = await render_chart(ctx, type="hbar", title="x", resultId=rid, xKey="activity", series=[{"key": "cost", "label": "c"}])
    assert bad.is_error and bad.artifact["block"]["status"] == "invalid" and "activity, n" in bad.content
    unknown = await render_chart(ctx, type="hbar", title="x", resultId="r_0000000000", xKey="a", series=[{"key": "n", "label": "n"}])
    assert unknown.is_error and unknown.artifact["block"]["invalidReason"] == "unknown resultId"
    nope = await render_chart(ctx, type="pie", title="x", resultId=rid)
    assert nope.is_error and nope.artifact["block"]["status"] == "invalid"


async def test_render_chart_cannot_read_another_threads_result(ctx, deps):
    s = await run_sql(ctx, "select 1 as n", "x")
    other = ToolContext(deps, "om", "th_other", new_turn())
    r = await render_chart(other, type="stat", title="t", resultId=s.artifact["resultId"], tiles=[{"valueKey": "n", "label": "n"}])
    assert r.is_error and r.artifact["block"]["invalidReason"] == "unknown resultId"


async def test_cost_model_estimate_and_set_updates_thread_state(ctx):
    est = await cost_model(ctx, action="estimate", object_type="orders", automate_activities=["payment reminder"])
    kinds = [t.get("line") for t in est.artifact["blocks"][0]["spec"]["tiles"]]
    assert kinds == ["count", "labor", "cash"] and est.artifact["assumptionsChanged"] is False
    st = await cost_model(ctx, action="set", role_rates={"AR clerk": 60})
    assert st.state_update == {"cost_assumptions": {"role_rates": {"AR clerk": 60.0}}} and st.artifact["assumptionsChanged"] is True
    bad = await cost_model(ctx, action="estimate", automate_activities=["Payment Reminder"])
    assert bad.is_error and "did you mean 'payment reminder'" in bad.content


async def test_todo_write_replaces_list_and_emits_event(ctx):
    r = await todo_write(ctx, [{"id": "1", "content": "Find waits", "status": "in_progress"}, {"id": "2", "content": "Size it", "status": "pending"}])
    assert r.state_update["todos"][0]["id"] == "1" and r.artifact == {"kind": "todos", "count": 2}
    assert ctx.events[-1]["type"] == "data-todos" and ctx.events[-1]["id"] == "todos"
    bad = await todo_write(ctx, [{"id": "1", "content": "a", "status": "in_progress"}, {"id": "2", "content": "b", "status": "in_progress"}])
    assert bad.is_error


async def test_malformed_query_and_rejected_structure_do_not_spend_the_sql_budget(ctx):
    r = await run_sql(ctx, 'select count(*) from events"', "x")
    assert r.is_error and r.artifact["error"]["errorType"] == "MalformedQuery" and "LIMIT" not in r.artifact["query"]
    assert ctx.turn["consecutive_sql_failures"] == 0
    await run_sql(ctx, "drop table events", "bad")
    assert ctx.turn["run_sql_calls"] == 0 and ctx.turn["consecutive_sql_failures"] == 1
