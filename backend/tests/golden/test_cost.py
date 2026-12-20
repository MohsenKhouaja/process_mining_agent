import duckdb
import pytest

from observe.config import get_dataset
from observe.cost.model import CostEngine
from observe.mcp.local import LocalDuck
from observe.taxonomy import Taxonomy

pytestmark = pytest.mark.golden


@pytest.fixture(scope="module")
def om(tmp_path_factory):
    from observe.datasets.prepare import prepare_dataset

    out = tmp_path_factory.mktemp("om_cost")
    prepare_dataset("om", out_dir=out)
    return out, CostEngine(LocalDuck(out / "ocel.duckdb"), Taxonomy.load(out), get_dataset("om"))


def tile(out, key):
    return out.blocks[0].rows[0][out.blocks[0].columns.index(key)]


async def test_get_returns_defaults_with_source_default(om):
    _, eng = om
    out = await eng.run("get")
    rows = {r[0]: r for r in out.blocks[0].rows}
    assert rows["AR clerk hourly rate"][1] == "45" and rows["AR clerk hourly rate"][2] == "default"
    assert rows["Exception rate"][1] == "15%"


async def test_estimate_automating_reminders_labor_is_built_from_counts_not_averages(om):
    _, eng = om
    out = await eng.run("estimate", object_type="orders", automate_activities=["payment reminder"])
    # independent arithmetic: 566 reminders x 6 min / 60 x 45 per hour = 2547 over the log; annualised, less 15% exceptions
    days = Taxonomy.load(om[0]).raw["time_span"]["days"]
    expected = 566 * 6 / 60 * 45 * 365 / days * 0.85
    assert tile(out, "labor_saving_year") == pytest.approx(expected, rel=0.01)
    assert tile(out, "cases_affected") == 443


async def test_cash_at_stake_sums_distinct_owning_orders_never_fanned_out(om):
    path, eng = om
    out = await eng.run("estimate", object_type="items", automate_activities=["payment reminder"])
    con = duckdb.connect(str(path / "ocel.duckdb"), read_only=True)
    truth = con.execute(
        """select sum(price) from orders_current where object_id in (
             select eo.object_id from events e join event_objects eo using(event_id)
             where e.activity = 'payment reminder' and eo.object_type = 'orders')""").fetchone()[0]
    assert tile(out, "cash_at_stake") == pytest.approx(truth, rel=1e-9)
    assert tile(out, "cash_at_stake") < 4_761_910 + 1  # never the fanned-out $22.7M


async def test_set_overrides_and_marks_the_source(om):
    _, eng = om
    out = await eng.run("set", role_rates={"AR clerk": 60}, exception_rate=0.3)
    rows = {r[0]: r for r in out.blocks[0].rows}
    assert rows["AR clerk hourly rate"][1] == "60" and rows["AR clerk hourly rate"][2] == "you"
    assert rows["Exception rate"][1] == "30%"
    assert out.assumptions_changed and out.assumptions["exception_rate"] == 0.3
    again = await eng.run("estimate", object_type="orders", automate_activities=["payment reminder"], assumptions=out.assumptions)
    base = await eng.run("estimate", object_type="orders", automate_activities=["payment reminder"])
    assert tile(again, "labor_saving_year") > tile(base, "labor_saving_year") * 0.8  # 60/45 * 0.7/0.85 ~ 1.098


async def test_unknown_activity_is_a_clear_error(om):
    _, eng = om
    with pytest.raises(ValueError, match="Unknown activit"):
        await eng.run("estimate", object_type="orders", automate_activities=["Payment Reminder"])


async def test_cash_and_labor_are_labelled_separately(om):
    _, eng = om
    out = await eng.run("estimate", object_type="orders", automate_activities=["payment reminder"])
    lines = {t["valueKey"]: t.get("line") for t in out.blocks[0].spec["tiles"]}
    assert lines["labor_saving_year"] == "labor" and lines["cash_at_stake"] == "cash"


async def test_estimate_exposes_the_editable_assumptions_for_the_what_if_card(om):
    _, eng = om
    out = await eng.run("estimate", object_type="orders", automate_activities=["payment reminder"])
    w = out.what_if
    assert w["objectType"] == "orders" and w["automateActivities"] == ["payment reminder"]
    assert w["exceptionRate"] == 0.15 and w["currency"] == "currency units"
    assert w["activities"] == [{"name": "payment reminder", "minutes": 6.0, "role": "AR clerk"}]
    assert w["roles"] == [{"role": "AR clerk", "rate": 45.0}]
    assert w["userSet"] == []


async def test_what_if_marks_what_the_user_changed(om):
    _, eng = om
    out = await eng.run("estimate", object_type="orders", automate_activities=["payment reminder"],
                        assumptions={"role_rates": {"AR clerk": 60}, "exception_rate": 0.3})
    assert out.what_if["roles"] == [{"role": "AR clerk", "rate": 60.0}] and out.what_if["exceptionRate"] == 0.3
    assert sorted(out.what_if["userSet"]) == ["exception_rate", "rate:AR clerk"]
