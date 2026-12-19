"""Malformed run_sql arguments: the real corrupted inputs stored by the live Haiku run, repaired or refused."""
import json
from pathlib import Path

import pytest
import sqlglot

from observe.sql.validate import open_quote, structural_check
from observe.tools.args import parse_strict, repair_run_sql_args
from observe.tools.registry import BY_NAME

FIXTURES = json.loads((Path(__file__).parent / "fixtures" / "bad_run_sql_args.json").read_text())


@pytest.mark.parametrize("fx", FIXTURES, ids=[f["case"] for f in FIXTURES])
def test_stored_corrupted_inputs_are_repaired_into_one_clean_query(fx):
    fix = repair_run_sql_args(fx["input"])
    q = fix.args["query"]
    assert fix.problem is None and fix.notes
    assert "purpose" not in q.lower()[-200:]
    assert open_quote(q) is None
    sqlglot.parse_one(q, read="duckdb")          # no stray JSON or quote left: it parses
    if fx["expected_purpose"]:
        assert fix.args["purpose"] == fx["expected_purpose"]


def test_clean_arguments_are_left_alone():
    args = {"purpose": "count orders", "query": "select count(*) from orders_current"}
    fix = repair_run_sql_args(args)
    assert fix.args == args and not fix.notes and fix.problem is None


def test_a_real_purpose_column_is_not_mistaken_for_a_swallowed_key():
    args = {"purpose": "x", "query": 'select t."purpose" = \'a\' as p from t'}
    assert repair_run_sql_args(args).args == args


def test_a_double_quote_inside_a_string_literal_is_not_a_stray_quote():
    args = {"purpose": "x", "query": "select 'say \"hi' as s"}
    fix = repair_run_sql_args(args)
    assert fix.args == args and fix.problem is None


def test_unrepairable_open_quote_is_a_typed_problem():
    fix = repair_run_sql_args({"query": "select 'abc from events", "purpose": "x"})
    assert fix.problem and "quote" in fix.problem.lower()


def test_missing_query_is_a_problem_not_a_crash():
    fix = repair_run_sql_args({"purpose": "x"})
    assert fix.problem and "query" in fix.problem


def test_open_quote_tracks_literals_identifiers_and_comments():
    assert open_quote("select 1") is None
    assert open_quote('select "a" from t') is None
    assert open_quote("select 'it''s' -- don't\nfrom t") is None
    assert open_quote('select a from t"') == '"'
    assert open_quote("select 'a from t") == "'"


def test_limit_is_not_appended_after_an_unbalanced_quote():
    g = structural_check('select a from per_case"')
    assert not g.ok and "unbalanced" in g.reason.lower() and "LIMIT" not in g.sql


def test_parse_strict_rejects_what_the_lenient_parser_would_accept():
    assert parse_strict('{"query": "select 1", "purpose": "x"}') == {"query": "select 1", "purpose": "x"}
    assert parse_strict('{"query": "select 1", "purpose": "x"') is None
    assert parse_strict('["not", "an", "object"]') is None
    assert parse_strict("") is None


def test_run_sql_schema_puts_purpose_first_and_optional():
    params = BY_NAME["run_sql"].openai_schema()["function"]["parameters"]
    assert list(params["properties"]) == ["purpose", "query"]
    assert params["required"] == ["query"]
