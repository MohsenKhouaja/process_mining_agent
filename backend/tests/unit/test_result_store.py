import time

from observe.results.store import ResultStore


def make(tmp_path):
    return ResultStore(tmp_path / "r.sqlite")


def test_put_returns_r_plus_10_hex_and_get_round_trips(tmp_path):
    s = make(tmp_path)
    rid = s.put("th_1", "om", ["a", "b"], ["VARCHAR", "BIGINT"], [["x", 1], ["y", None]], total=2, source={"tool": "run_sql"})
    assert rid.startswith("r_") and len(rid) == 12 and int(rid[2:], 16) >= 0
    got = s.get("th_1", rid)
    assert got.columns == ["a", "b"] and got.rows == [["x", 1], ["y", None]] and got.total == 2 and got.dataset_id == "om"


def test_results_are_thread_scoped(tmp_path):
    s = make(tmp_path)
    rid = s.put("th_1", "om", ["a"], ["INTEGER"], [[1]], total=1, source={})
    assert s.get("th_2", rid) is None
    assert s.get("th_1", "r_doesnotexist") is None


def test_page_slices_rows(tmp_path):
    s = make(tmp_path)
    rid = s.put("t", "om", ["n"], ["INTEGER"], [[i] for i in range(10)], total=10, source={})
    assert s.get("t", rid).page(offset=3, limit=4) == [[3], [4], [5], [6]]


def test_purge_drops_expired_rows(tmp_path):
    s = make(tmp_path)
    rid = s.put("t", "om", ["n"], ["INTEGER"], [[1]], total=1, source={})
    assert s.purge(older_than_s=-1) == 1
    assert s.get("t", rid) is None


def test_lower_bound_total_survives(tmp_path):
    s = make(tmp_path)
    rid = s.put("t", "om", ["n"], ["INTEGER"], [[1]], total="≥1024", source={})
    assert s.get("t", rid).total == "≥1024"
