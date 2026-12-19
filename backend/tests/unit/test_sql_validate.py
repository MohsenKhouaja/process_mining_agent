"""validate(): the 30-query dialect matrix. sqlglot is advisory for grammar and strict only for safety."""
import pytest

from observe.sql.validate import structural_check

ACCEPT = [
    "select 1",
    "select 1;",
    "SELECT activity, count(*) AS n FROM events GROUP BY ALL ORDER BY n DESC",
    "with c as (select case_id, count(*) k from case_events_items group by 1) select * from c",
    "from events select *",
    "from events",
    "select * exclude (ts) from events",
    "select * replace (lower(activity) as activity) from events",
    "select * from events qualify row_number() over (partition by activity order by ts) = 1",
    "select epoch(ts) / 86400 from events",
    'select "activity" from events',
    "select 1 union all select 2",
    "values (1), (2)",
    "select * from events limit 5",
    "select * from events limit 5 offset 10",
    "select * from (select 1 as a) t",
    "select date_diff('day', ts, ts) from events",
    "select a::int from (select '1' as a)",
    "select unnest([1, 2, 3])",
    "select list_aggr([1, 2], 'sum')",
    "select ';' as semi",
    "select 1 -- trailing comment",
    "select string_agg(activity, '>' order by seq) from case_events_items group by case_id",
    "select * from events e join event_objects eo using (event_id) where eo.qualifier = 'item'",
    "select count(*) filter (where activity = 'pay order') from events",
    "select strftime(ts, '%Y-%m') m, count(*) from events group by 1",
    "select * from duckdb_tables()",
]
REJECT = [
    ("drop table events", "only"),
    ("select 1; drop table events", "one statement"),
    ("select 1; select 2", "one statement"),
    ("copy events to '/tmp/x.csv'", "only"),
    ("attach '/etc/passwd' as x", "only"),
    ("pragma database_list", "only"),
    ("set threads = 1", "only"),
    ("install httpfs", "only"),
    ("insert into events select * from events", "only"),
    ("update events set activity = 'x'", "only"),
    ("delete from events", "only"),
    ("create table t as select 1", "only"),
    ("with x as (select 1) delete from events", "only"),
    ("select * from read_csv('/etc/passwd')", "file"),
    ("select * from read_parquet('x.parquet')", "file"),
    ("select * from '/etc/passwd'", "file"),
    ("select getenv('HOME')", "function"),
    ("", "empty"),
    ("-- nothing here", "empty"),
    ("call pragma_version()", "only"),
    ("explain select 1", "only"),
]


@pytest.mark.parametrize("sql", ACCEPT)
def test_accepts_read_only_duckdb_queries(sql):
    g = structural_check(sql)
    assert g.ok, g.reason


@pytest.mark.parametrize("sql,why", REJECT)
def test_rejects_unsafe_or_empty(sql, why):
    g = structural_check(sql)
    assert not g.ok
    assert why in g.reason.lower()


def test_unparseable_but_safe_sql_continues_with_parsed_false():
    # grammar belongs to DuckDB's EXPLAIN, not sqlglot
    g = structural_check("select from from")
    assert g.ok and g.parsed is False


def test_unparseable_multi_statement_is_still_rejected():
    g = structural_check("select from from; drop table events")
    assert not g.ok


def test_limit_is_injected_when_missing():
    assert structural_check("select * from events").sql.rstrip().endswith("LIMIT 500")
    assert structural_check("select * from events;").sql.count("LIMIT") == 1
    assert structural_check("select 1 -- c").sql.splitlines()[-1].strip() == "LIMIT 500"


def test_existing_limit_is_kept():
    assert structural_check("select * from events limit 5").sql.count("LIMIT") + structural_check("select * from events limit 5").sql.lower().count("limit") == 1
    assert "500" not in structural_check("select * from events limit 5").sql
    assert "500" not in structural_check("select * from events limit 5 offset 2").sql


def test_union_gets_a_limit_and_subquery_limit_does_not_count():
    assert "LIMIT 500" in structural_check("select 1 union all select 2").sql
    assert "LIMIT 500" in structural_check("select * from (select * from events limit 3) t").sql


def test_identifiers_are_extracted_for_warnings():
    g = structural_check("select activity from events where activity = 'pay order' and qualifier in ('item','order')")
    assert "pay order" in g.string_literals and "item" in g.string_literals
    assert "events" in g.tables
