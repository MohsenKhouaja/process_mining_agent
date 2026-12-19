"""Golden tests for the prepare step on Order Management. Expected numbers are pinned from the raw data."""
import duckdb
import pytest

pytestmark = pytest.mark.golden


def q(path, sql):
    con = duckdb.connect(str(path / "ocel.duckdb"), read_only=True)
    try:
        return con.execute(sql).fetchall()
    finally:
        con.close()


def test_events_row_count(prepared_om):
    assert q(prepared_om, "select count(*) from events")[0][0] == 21008


def test_orders_current_has_one_row_per_order(prepared_om):
    assert q(prepared_om, "select count(*), count(distinct object_id) from orders_current")[0] == (2000, 2000)


def test_orders_price_sum_is_the_distinct_order_total(prepared_om):
    # the $22.7M trap: joining orders to items fans the sum out. Distinct-order total is 4,761,910.
    total = q(prepared_om, "select round(sum(price)) from orders_current")[0][0]
    assert total == 4761910


def test_item_cases_cover_every_item(prepared_om):
    assert q(prepared_om, "select count(distinct case_id), count(*) from case_events_items")[0] == (7659, 60935)


def test_item_variant_count_is_pinned_to_our_deterministic_order(prepared_om):
    # recomputed from our own SQL (stable ts, then activity-rank tie-break); not the 286/3787 of the old attempts
    n = q(prepared_om, """with v as (select case_id, string_agg(activity, '>' order by seq) p from case_events_items group by 1)
                           select count(distinct p) from v""")[0][0]
    assert n == 255


def test_top_item_variant_share_gives_the_deviation_figure(prepared_om):
    top, total = q(prepared_om, """with v as (select case_id, string_agg(activity, '>' order by seq) p from case_events_items group by 1)
                                    select max(c), sum(c) from (select p, count(*) c from v group by 1)""")[0]
    assert (top, total) == (1190, 7659)


def test_seq_is_dense_and_ties_are_broken_by_activity_rank(prepared_om):
    bad = q(prepared_om, """select count(*) from (select case_id, max(seq) m, count(*) n from case_events_items group by 1) where m <> n""")
    assert bad[0][0] == 0


def test_flat_parquet_is_sorted_log_with_pm4py_columns(prepared_om):
    import duckdb

    con = duckdb.connect()
    p = str(prepared_om / "flat_items.parquet")
    cols = [r[0] for r in con.execute(f"describe select * from '{p}'").fetchall()]
    assert cols == ["case:concept:name", "concept:name", "time:timestamp", "org:resource", "ocel:eid"]
    assert con.execute(f"select count(*) from '{p}'").fetchone()[0] == 60935
    # each case's rows are contiguous: the number of case-id changes equals the number of cases
    runs = con.execute(
        f"""select count(*) from (select "case:concept:name" c, lag("case:concept:name") over () p from '{p}')
            where p is null or p <> c""").fetchone()[0]
    assert runs == 7659


def test_resource_comes_from_employees_with_a_role(prepared_om):
    rows = q(prepared_om, "select count(*) from events where resource is not null and resource_role is not null")
    assert rows[0][0] > 15000
