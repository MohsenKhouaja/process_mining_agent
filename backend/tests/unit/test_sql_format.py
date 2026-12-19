from observe.sql.format import format_preview


def test_pipe_table_with_null_marker_and_footer():
    out = format_preview(["activity", "n"], [["pay order", 2000], [None, 5]], total=2, result_id="r_0123456789")
    lines = out.splitlines()
    assert lines[0] == "activity | n"
    assert lines[1] == "pay order | 2000"
    assert lines[2] == "(null) | 5"
    assert "resultId=r_0123456789" in out
    assert "showing 2 of 2 rows" in out


def test_long_cells_are_clipped_at_500_chars():
    out = format_preview(["t"], [["x" * 900]], total=1, result_id="r_a")
    cell = out.splitlines()[1]
    assert len(cell) <= 500 + 1 and cell.endswith("…")


def test_rows_stop_at_the_character_budget_and_footer_says_so():
    rows = [[f"row-{i}-" + "y" * 80] for i in range(1000)]
    out = format_preview(["c"], rows, total=1000, result_id="r_b", budget=2000)
    assert len(out) < 2600
    assert "showing" in out and "of 1000 rows" in out
    assert "omitted rows are not missing data" in out.lower()


def test_empty_result_is_a_valid_answer():
    out = format_preview(["a"], [], total=0, result_id="r_c")
    assert out.startswith("0 rows.")
    assert "valid answer" in out


def test_lower_bound_total_is_marked():
    out = format_preview(["a"], [[1]], total="≥1024", result_id="r_d")
    assert "of ≥1024 rows" in out


def test_floats_are_trimmed_and_bools_are_lowercase():
    out = format_preview(["x", "b"], [[1.5000000001, True]], total=1, result_id="r_e")
    assert "1.5 | true" in out
