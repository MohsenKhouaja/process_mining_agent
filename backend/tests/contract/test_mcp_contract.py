"""Contract tests against the real MCP subprocesses (slow). Needs `uvx` and the prepared `om` dataset."""
import duckdb
import pytest
import pytest_asyncio

from observe.config import get_dataset
from observe.mcp.duck import DuckClient
from observe.mcp.handles import HandleManager
from observe.mcp.supervisor import McpSupervisor, TransientToolError, default_specs
from observe.sql.errors import SqlFailure

pytestmark = [pytest.mark.slow, pytest.mark.asyncio(loop_scope="module")]


@pytest_asyncio.fixture(scope="module", loop_scope="module")
async def sup():
    ds = get_dataset("om")
    if not ds.duckdb_path.exists():
        pytest.skip("run `python -m observe.datasets.prepare om` first")
    s = McpSupervisor(default_specs(["om"]))
    await s.start()
    yield s
    await s.stop()


async def test_execute_query_returns_typed_columns_and_rows(sup):
    r = await DuckClient(sup, "om").execute("select activity, count(*) n from events group by 1 order by 2 desc, 1")
    assert r.columns == ["activity", "n"] and r.column_types[0] == "VARCHAR"
    assert r.rows[0][0] == "pick item" and r.rows[0][1] == 7659
    assert not r.truncated


async def test_binder_error_becomes_a_typed_retryable_error_at_explain(sup):
    with pytest.raises(SqlFailure) as ei:
        await DuckClient(sup, "om").explain("select actvity from events")
    e = ei.value.error
    assert (e.kind, e.stage, e.error_type) == ("retryable", "explain", "BinderException")
    assert e.hint and "activity" in e.hint


async def test_writes_are_refused_by_the_read_only_connection(sup):
    with pytest.raises(SqlFailure) as ei:
        await DuckClient(sup, "om").execute("create table x as select 1")
    assert ei.value.error.kind == "fatal"


async def test_truncation_is_reported_and_a_count_is_available(sup):
    d = DuckClient(sup, "om")
    r = await d.execute("select * from events")
    assert r.truncated and len(r.rows) < 21008
    assert await d.count_rows("select * from events") == 21008


async def test_pm4py_variants_equal_our_sql_variant_count(sup):
    h = HandleManager(sup)
    res = await h.call_with_log("om", "items", "get_variants", {"top_k": 3})
    assert not res.is_error
    n_sql = duckdb.connect(str(get_dataset("om").duckdb_path), read_only=True).execute(
        """with v as (select case_id, string_agg(activity, '>' order by seq) p from case_events_items group by 1)
           select count(distinct p) from v""").fetchone()[0]
    assert res.structured["total_variants"] == n_sql == 255
    assert res.structured["variants"][0]["count"] == 1190


async def test_expired_handle_is_reloaded_transparently(sup):
    h = HandleManager(sup)
    await h.ensure_log("om", "items")
    h._cache[("om", "items")] = "log-doesnotexist"  # simulate the 1h TTL expiring in the pm4py process
    res = await h.call_with_log("om", "items", "get_case_durations", {})
    assert not res.is_error and res.structured["count"] == 7659


async def test_timeout_restarts_the_server_and_it_recovers(sup):
    with pytest.raises(TransientToolError):
        await sup.call("pm4py", "ping", {}, timeout=0.0001)
    res = await sup.call("pm4py", "ping", {}, timeout=60)
    assert "pong" in res.text

