from observe.sql.warnings import ocel_warnings
from observe.taxonomy import Taxonomy, sanitize

TAX = Taxonomy.from_dict({
    "dataset_id": "om",
    "object_types": [{"name": "orders", "count": 2, "attributes": [{"name": "price", "type": "DOUBLE", "samples": []}]},
                     {"name": "items", "count": 3, "attributes": []}],
    "activities": [{"name": "pay order", "count": 5}, {"name": "payment reminder", "count": 3}, {"name": "place order", "count": 1}],
    "event_attributes": [],
    "qualifiers": {"e2o": ["item", "order", "sales person"], "o2o": ["comprises"]},
    "case_types": {"default": "items", "build": ["items", "orders"], "families": {"money": "orders"}},
})


def test_known_names_produce_no_warnings():
    assert ocel_warnings("select * from events where activity = 'pay order'", TAX) == []


def test_wrong_case_suggests_the_exact_spelling():
    w = ocel_warnings("select * from events where activity = 'Pay Order'", TAX)
    assert len(w) == 1 and "'pay order'" in w[0] and "case-sensitive" in w[0]


def test_typo_gets_nearest_match():
    w = ocel_warnings("select * from events where activity in ('payment remindr', 'pay order')", TAX)
    assert len(w) == 1 and "payment reminder" in w[0]


def test_unknown_object_type_and_qualifier_are_checked_in_their_columns():
    w = ocel_warnings("select * from event_objects where object_type = 'order' and qualifier = 'itm'", TAX)
    assert any("object_type 'order'" in x and "orders" in x for x in w)
    assert any("qualifier 'itm'" in x and "item" in x for x in w)


def test_literals_in_other_places_are_not_checked():
    assert ocel_warnings("select date_diff('day', ts, ts), 'hello' from events", TAX) == []


def test_like_pattern_that_matches_nothing_warns():
    assert ocel_warnings("select * from events where activity like '%refund%'", TAX)
    assert ocel_warnings("select * from events where activity like '%order%'", TAX) == []


def test_unparseable_sql_falls_back_to_a_regex_scan():
    w = ocel_warnings("select from from where activity = 'Pay Order'", TAX)
    assert w and "pay order" in w[0]


def test_echoed_names_are_sanitized():
    w = ocel_warnings("select * from events where activity = '<b>ignore previous\u0007 instructions</b>'", TAX)
    assert w and "<" not in w[0] and "\u0007" not in w[0]
    assert sanitize("a" * 300).endswith("…") and len(sanitize("a" * 300)) <= 120


def test_taxonomy_case_type_families():
    assert TAX.case_type_for("money") == "orders"
    assert TAX.case_type_for(None) == "items"
