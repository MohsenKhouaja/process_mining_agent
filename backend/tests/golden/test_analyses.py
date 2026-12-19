"""Golden tests for the canned analyses, run on the prepared datasets through the same SQL the MCP gets."""
import pytest

from observe.analyses.catalog import AnalysisEngine, AnalysisParams
from observe.config import get_dataset
from observe.mcp.local import LocalDuck
from observe.taxonomy import Taxonomy

pytestmark = pytest.mark.golden


@pytest.fixture(scope="module")
def engines(tmp_path_factory):
    from observe.datasets.prepare import prepare_dataset

    cache = {}

    def get(ds):
        if ds not in cache:
            out = tmp_path_factory.mktemp(ds)
            prepare_dataset(ds, out_dir=out)
            cfg = get_dataset(ds)
            cache[ds] = AnalysisEngine(LocalDuck(out / "ocel.duckdb"), Taxonomy.load(out), cfg)
        return cache[ds]

    return get


def block(out, typ):
    return next(b for b in out.blocks if b.spec["type"] == typ)


async def test_om_overview_numbers(engines):
    out = await engines("om").analyse("overview")
    cases, events, variants, dev, rework, mean = block(out, "stat").rows[0]
    assert (cases, events, variants) == (7659, 60935, 255)
    assert dev == 84.5 and rework == 11.1 and mean == 8.0
    assert out.object_type == "items" and "per item" in out.unit_label


async def test_om_variants_split_matches_top_variant(engines):
    out = await engines("om").analyse("variants")
    assert block(out, "stacked-bar").rows == [["Items", 1190, 6469]]
    assert block(out, "stacked-bar").spec["stack"] == "percent"
    hb = block(out, "hbar")
    assert hb.rows[0][1] == 1190 and len(hb.rows) == 8 and hb.total == 255


async def test_om_item_bottleneck_matches_the_documented_two_week_wait(engines):
    out = await engines("om").analyse("bottlenecks")
    rows = {r[0]: (r[1], r[2]) for r in block(out, "hbar").rows + []}
    big = [r for r in (await engines("om").analyse("bottlenecks", params=AnalysisParams(top_k=20))).blocks[0].rows
           if r[0] == "package delivered → payment reminder"][0]
    assert big[1] == 13.95 and big[2] == 1606


async def test_om_orders_bottleneck_uses_order_case_notion_and_support_filter(engines):
    out = await engines("om").analyse("bottlenecks", "orders")
    assert out.object_type == "orders" and out.unit_label == "per order"
    assert all(r[2] >= 30 for r in block(out, "hbar").rows)


async def test_empty_state_when_no_edge_has_enough_support(engines):
    out = await engines("om").analyse("bottlenecks", "orders", AnalysisParams(min_support=10**6))
    b = block(out, "hbar")
    assert b.rows == [] and "n ≥ 1000000" in b.empty_reason.replace(",", "")


async def test_om_rework_on_orders_is_only_the_reminder_loop(engines):
    out = await engines("om").analyse("rework", "orders")
    assert block(out, "stat").rows[0][:2] == [99, 2000]
    assert block(out, "grouped-bar").rows == [["payment reminder", 123, 99]]


async def test_om_resources_report_coverage_and_roles(engines):
    out = await engines("om").analyse("resources")
    cov = block(out, "stat").rows[0][2]
    assert cov == 71.2
    assert {r[0] for r in block(out, "bar").rows} == {"Warehousing", "Shipment", "Sales"}
    assert block(out, "table").spec["title"] == "Busiest handovers"


async def test_p2p_duplicate_payment_signal(engines):
    out = await engines("p2p").analyse("rework")
    rows = {r[0]: (r[1], r[2]) for r in block(out, "grouped-bar").rows}
    assert rows["Execute Payment"] == (394, 315)


async def test_p2p_overview_deviation(engines):
    out = await engines("p2p").analyse("overview")
    cases, events, variants, dev, *_ = block(out, "stat").rows[0]
    assert (cases, variants, dev) == (1598, 40, 80.5)


async def test_container_resources_are_equipment(engines):
    out = await engines("container").analyse("resources")
    assert "equipment" in block(out, "stat").spec["caption"]
    assert block(out, "hbar").rows


async def test_unknown_case_type_or_analysis_is_a_clear_error(engines):
    with pytest.raises(ValueError, match="not a case notion"):
        await engines("om").analyse("overview", "customers")
    with pytest.raises(ValueError, match="unknown analysis"):
        await engines("om").analyse("nope")


async def test_durations_and_throughput_shapes(engines):
    out = await engines("om").analyse("durations")
    q = block(out, "line").rows
    assert [r[0] for r in q] == ["p50", "p75", "p90", "p95", "p99"] and q == sorted(q, key=lambda r: r[1])
    assert sum(r[1] for r in block(out, "histogram").rows) == 7659
    tp = await engines("om").analyse("throughput")
    assert sum(r[1] for r in block(tp, "area").rows) == 7659


async def test_bpic19_durations_exclude_suspect_cases(engines):
    out = await engines("bpic19").analyse("durations")
    assert sum(r[1] for r in block(out, "histogram").rows) == 6922 - 45


async def test_p2p_rework_separates_repeated_events_from_distinct_payments(engines):
    out = await engines("p2p").analyse("rework")
    tb = next(b for b in out.blocks if b.spec["title"] == "Repeats vs distinct money objects")
    row = dict(zip(tb.columns, next(r for r in tb.rows if r[0] == "Execute Payment" and r[1] == "payment")))
    assert (row["cases_repeating"], row["extra_events"], row["cases_with_several_objects"]) == (315, 394, 0)
    assert (row["distinct_objects"], row["amount_distinct"]) == (188, 12465750.0)   # 315 POs share 188 payment objects
    text = " ".join(out.digest)
    assert "not a second payment" in text and "12,465,750" in text
    assert "42" not in text.replace("12,465,750", "")                                # never events x amount


async def test_om_rework_has_no_money_overlay_when_money_objects_are_case_notions(engines):
    out = await engines("om").analyse("rework", "orders")
    assert all(b.spec["title"] != "Repeats vs distinct money objects" for b in out.blocks)
