import pytest
from pydantic import ValidationError

from observe.charts.spec import ChartSpec, build_block

RID = "r_0123456789"
COLS = ["activity", "n", "label"]
TYPES = ["VARCHAR", "BIGINT", "VARCHAR"]


def spec(**kw):
    base = dict(type="hbar", title="Events per activity", resultId=RID, xKey="activity",
                series=[{"key": "n", "label": "Events"}])
    base.update(kw)
    return ChartSpec(**base)


def test_valid_hbar_spec():
    assert spec().type == "hbar"


@pytest.mark.parametrize("kw", [
    dict(xKey=None), dict(series=None), dict(series=[]),
    dict(series=[{"key": f"k{i}", "label": "x"} for i in range(6)]),
    dict(title="x" * 81), dict(caption="x" * 201), dict(resultId="r_xyz"),
    dict(type="pie"), dict(colour="red"),
])
def test_invalid_specs_are_rejected(kw):
    with pytest.raises(ValidationError):
        spec(**kw)


def test_stat_needs_tiles_and_table_needs_columns():
    with pytest.raises(ValidationError):
        ChartSpec(type="stat", title="t", resultId=RID)
    with pytest.raises(ValidationError):
        ChartSpec(type="table", title="t", resultId=RID)
    ChartSpec(type="stat", title="t", resultId=RID, tiles=[{"valueKey": "n", "label": "N"}])
    ChartSpec(type="table", title="t", resultId=RID, columns=[{"key": "n", "label": "N"}])


def test_categorical_sorted_by_first_series_desc_and_capped_at_20_with_overflow():
    rows = [[f"a{i}", i, "x"] for i in range(30)]
    b = build_block(spec(), COLS, TYPES, rows, total=30, ordered=False)
    assert b.status == "ok" and len(b.data) == 20
    assert b.data[0] == {"activity": "a29", "n": 29, "label": "x"}
    assert b.overflow.model_dump() == {"shown": 20, "total": 30, "totalIsLowerBound": False}


def test_an_ordered_query_keeps_its_order():
    rows = [["b", 1, ""], ["a", 5, ""]]
    b = build_block(spec(), COLS, TYPES, rows, total=2, ordered=True)
    assert [d["activity"] for d in b.data] == ["b", "a"] and b.overflow is None


def test_lower_bound_total():
    rows = [[f"a{i}", i, ""] for i in range(25)]
    b = build_block(spec(), COLS, TYPES, rows, total="≥1024", ordered=False)
    assert b.overflow.model_dump() == {"shown": 20, "total": 1024, "totalIsLowerBound": True}


def test_empty_rows_are_an_explicit_empty_state_not_an_error():
    b = build_block(spec(), COLS, TYPES, [], total=0, ordered=False, empty_reason="No transitions with n ≥ 30.")
    assert b.status == "empty" and b.emptyReason == "No transitions with n ≥ 30." and b.data == []


def test_unknown_key_or_non_numeric_series_is_invalid_with_reason():
    b = build_block(spec(series=[{"key": "cost", "label": "c"}]), COLS, TYPES, [["a", 1, ""]], total=1, ordered=False)
    assert b.status == "invalid" and "cost" in b.invalidReason and "activity" in b.invalidReason
    b = build_block(spec(series=[{"key": "label", "label": "l"}]), COLS, TYPES, [["a", 1, "x"]], total=1, ordered=False)
    assert b.status == "invalid" and "numeric" in b.invalidReason
    b = build_block(spec(xKey="nope"), COLS, TYPES, [["a", 1, "x"]], total=1, ordered=False)
    assert b.status == "invalid" and "nope" in b.invalidReason


def test_time_series_sorted_ascending_by_x_and_capped_at_366():
    rows = [[f"2023-{(i // 28) % 12 + 1:02d}-{i % 28 + 1:02d}-{i}", i, ""] for i in range(400)][::-1]
    b = build_block(spec(type="area", xKey="activity"), COLS, ["TIMESTAMP", "BIGINT", "VARCHAR"], rows, total=400, ordered=False)
    xs = [d["activity"] for d in b.data]
    assert xs == sorted(xs) and len(xs) == 366


def test_stat_reads_row_zero_only():
    s = ChartSpec(type="stat", title="t", resultId=RID, tiles=[{"valueKey": "n", "label": "N", "line": "count"}])
    b = build_block(s, COLS, TYPES, [["a", 7, ""], ["b", 8, ""]], total=2, ordered=True)
    assert b.status == "ok" and len(b.data) == 1 and b.data[0]["n"] == 7 and b.overflow is None


def test_table_shows_20_rows_and_states_the_total():
    s = ChartSpec(type="table", title="t", resultId=RID, columns=[{"key": "activity", "label": "A"}, {"key": "n", "label": "N"}])
    rows = [[f"a{i}", i, ""] for i in range(50)]
    b = build_block(s, COLS, TYPES, rows, total=50, ordered=True)
    assert len(b.data) == 20 and b.data[0]["activity"] == "a0" and b.overflow.total == 50


def test_percent_stack_only_for_stacked_bar():
    with pytest.raises(ValidationError):
        spec(type="bar", stack="percent")
    assert spec(type="stacked-bar", stack="percent").stack == "percent"
