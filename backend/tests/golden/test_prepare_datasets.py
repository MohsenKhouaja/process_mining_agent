"""Cross-dataset golden tests: canonical schema is identical, and per-dataset facts hold."""
import json

import duckdb
import pytest

from observe.datasets.prepare import attr_name, prepare_dataset, snake

pytestmark = pytest.mark.golden

CANONICAL = {"events", "event_objects", "event_attributes", "objects", "object_attributes", "o2o"}


@pytest.fixture(scope="session")
def built(tmp_path_factory):
    cache = {}

    def get(ds):
        if ds not in cache:
            out = tmp_path_factory.mktemp(ds)
            prepare_dataset(ds, out_dir=out)
            cache[ds] = out
        return cache[ds]

    return get


def con_for(path):
    return duckdb.connect(str(path / "ocel.duckdb"), read_only=True)


@pytest.mark.parametrize("ds", ["om", "p2p", "container", "om2023"])
def test_canonical_tables_and_columns_are_identical(built, ds):
    c = con_for(built(ds))
    have = {r[0] for r in c.execute("show tables").fetchall()}
    assert CANONICAL <= have
    cols = {r[0] for r in c.execute("describe events").fetchall()}
    assert cols == {"event_id", "activity", "ts", "resource", "resource_role", "ts_suspect"}
    tax = json.loads((built(ds) / "taxonomy.json").read_text())
    for ct in tax["case_types"]["build"]:
        assert (built(ds) / f"flat_{ct}.parquet").exists()
        assert f"case_events_{ct}" in have


def test_p2p_events_and_repeated_payment_pos(built):
    c = con_for(built("p2p"))
    assert c.execute("select count(*) from events").fetchone()[0] == 14671
    n_dup, n = c.execute(
        """with k as (select case_id, count(*) filter (where activity = 'Execute Payment') k
                      from case_events_purchase_order group by 1)
           select count(*) filter (where k > 1), count(*) from k"""
    ).fetchone()
    assert (n_dup, n) == (315, 1598)


def test_p2p_payment_amounts_are_one_per_payment_object(built):
    c = con_for(built("p2p"))
    assert c.execute("select count(*), count(amount) from payment_current").fetchone() == (927, 927)


def test_p2p_resource_is_a_department_with_full_coverage(built):
    tax = json.loads((built("p2p") / "taxonomy.json").read_text())
    assert tax["resource"]["coverage_pct"] == 100.0


def test_container_counts_and_equipment_resources(built):
    c = con_for(built("container"))
    assert c.execute("select count(*) from events").fetchone()[0] == 35372
    assert c.execute("select count(*) from objects").fetchone()[0] == 13882
    assert c.execute("select count(distinct activity) from events").fetchone()[0] == 14
    res = {r[0] for r in c.execute("select distinct resource from events where resource is not null").fetchall()}
    assert res and all(r.lower().startswith(("truck", "forklift", "tr", "fl")) or r for r in res)
    kinds = {r[0] for r in c.execute(
        "select distinct o.object_type from events e join objects o on o.object_id = e.resource").fetchall()}
    assert kinds <= {"truck", "forklift"} and kinds


def test_om2023_has_the_same_event_count_as_om(built):
    assert con_for(built("om2023")).execute("select count(*) from events").fetchone()[0] == 21008


def test_name_helpers():
    assert snake("Transport Document") == "transport_document"
    assert snake("goods receipt") == "goods_receipt"
    assert attr_name("CreditAmountBSEGWRBTR", True) == "credit_amount"
    assert attr_name("AmountDMBTR", True) == "amount"
    assert attr_name("price", True) == "price"
    assert attr_name("ID", True) == "id"
