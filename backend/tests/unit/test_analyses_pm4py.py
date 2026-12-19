"""Canned analyses carry pm4py evidence (handover network, roles, temporal profile, self-loops) next to their SQL charts.

Runs on the prepared p2p dataset through local DuckDB, with a scripted pm4py server: no subprocess, no model.
"""
import json

import pytest

from observe.analyses.catalog import AnalysisEngine
from observe.config import get_dataset
from observe.mcp.local import LocalDuck
from observe.mcp.supervisor import McpResult
from observe.taxonomy import Taxonomy



def ok(payload):
    return McpResult(False, json.dumps(payload), payload)


REPLIES = {
    "get_variants": ok({"total_variants": 5, "variants": [{"trace": ["a"], "count": 1}]}),
    "get_case_durations": McpResult(True, "nope"),
    "discover_handover_network": ok({"sna_id": "sna-1", "num_resources": 3}),
    "abstract_sna": ok({"content": "Social network with 3 resources and 3 connections.\nTop 3 connections by weight:\n"
                                   "  (unassigned) -> (unassigned)  (weight=0.40)\n  Warehouse -> Warehouse  (weight=0.29)\n"
                                   "  Warehouse -> Finance  (weight=0.2141)\n"
                                   "  Procurement -> Manager  (weight=0.20)"}),
    "discover_organizational_roles": ok({"roles_id": "r", "num_roles": 3, "roles_preview": [
        {"activities": ["Create Goods Receipt"], "resources": ["Warehouse"], "size": 4042},
        {"activities": ["Execute Payment"], "resources": ["(unassigned)"], "size": 99},
        {"activities": ["Execute Payment", "Pay"], "resources": ["Finance", "(unassigned)"], "size": 1992}]}),
    "discover_temporal_profile": ok({"temporal_profile_id": "tp-1", "num_pairs": 2}),
    "abstract_temporal_profile": ok({"content": "The temporal profile is a model...\nFor this process, the model is:\n\n"
                                                "Cancel Thing -> Execute Payment :  AVG: 9344282.92 s  STD: 0.00 s\n"
                                                "Create Purchase Order -> Execute Payment :  AVG: 1344282.92 s  STD: 527544.42 s\n"
                                                "Create Purchase Order -> Approve Purchase Order :  AVG: 3600.00 s  STD: 7200.00 s"}),
    "abstract_dfg": ok({"content": "If I have a process with flow:\n\n"
                                   "Create Goods Receipt -> Create Goods Receipt ( frequency = 2208  performance = 150510.842 )\n"
                                   "Create PO -> Approve PO ( frequency = 1598  performance = 314902.265 )\n"}),
}


class FakeHandles:
    def __init__(self, replies):
        self.replies, self.calls = replies, []

    async def invoke(self, dataset_id, case_type, tool, args, *, need_log, need_ocel, resource_variant=False, timeout=120):
        self.calls.append((tool, resource_variant))
        r = self.replies.get(tool, McpResult(True, f"no script for {tool}"))
        return r

    async def call_with_log(self, dataset_id, case_type, tool, args, timeout=120):
        return await self.invoke(dataset_id, case_type, tool, args, need_log=True, need_ocel=False)


@pytest.fixture
def engine():
    cfg = get_dataset("p2p")
    if not (cfg.prepared_dir / "ocel.duckdb").exists():
        pytest.skip("p2p not prepared")
    h = FakeHandles(REPLIES)
    return AnalysisEngine(LocalDuck(cfg.prepared_dir / "ocel.duckdb"), Taxonomy.load(cfg.prepared_dir), cfg, h), h


async def test_resources_adds_the_pm4py_handover_network_and_roles_without_placeholders(engine):
    eng, h = engine
    out = await eng.analyse("resources")
    text = "\n".join(out.digest)
    assert out.engine == "mixed"
    assert ("discover_handover_network", True) in h.calls and ("discover_organizational_roles", True) in h.calls
    assert "Warehouse → Finance 21.4%" in text and "(unassigned)" not in text
    assert "Warehouse → Warehouse" not in text and "Warehouse -> Warehouse" not in text   # staying with one resource is no handover
    assert "Create Goods Receipt" in text and "4,042" in text      # a role doing one activity at volume


async def test_bottlenecks_adds_the_temporal_profile_in_days_with_the_most_unpredictable_wait(engine):
    eng, h = engine
    out = await eng.analyse("bottlenecks")
    text = "\n".join(out.digest)
    assert out.engine == "mixed" and ("discover_temporal_profile", False) in h.calls
    assert "Create Purchase Order → Execute Payment" in text and "15.6 d" in text   # 1,344,283 s, any two steps not just consecutive
    assert "1344282" not in text
    assert "Cancel Thing" not in text           # a pair seen once (no spread) or with a rare activity is noise, not a bottleneck
    assert "unpredictable" in text and "Create Purchase Order → Approve Purchase Order" in text.split("unpredictable")[1]   # sd/avg = 2


async def test_rework_adds_pm4py_immediate_repeats_from_the_directly_follows_graph(engine):
    eng, h = engine
    out = await eng.analyse("rework")
    text = "\n".join(out.digest)
    assert out.engine == "mixed" and ("abstract_dfg", False) in h.calls
    assert "Create Goods Receipt" in text.split("pm4py")[-1] and "2,208" in text and "1.7 d" in text
    assert "Create PO → Approve PO" not in text.split("pm4py")[-1]       # not a repeat


async def test_analyses_stay_sql_only_when_pm4py_fails(engine):
    eng, _ = engine
    eng.pm = FakeHandles({})            # every pm4py call errors
    for a in ("resources", "bottlenecks", "rework"):
        out = await eng.analyse(a)
        assert out.engine == "sql" and out.blocks and not any("pm4py" in d for d in out.digest)


@pytest.fixture
def tool_ctx(tmp_path):
    from observe.results.store import ResultStore
    from observe.runtime import build_local_runtime
    from observe.tools.base import Deps, ToolContext
    cfg = get_dataset("p2p")
    if not (cfg.prepared_dir / "ocel.duckdb").exists():
        pytest.skip("p2p not prepared")
    rt = build_local_runtime("p2p")
    rt.pm4py = FakeHandles(REPLIES)
    rt.analyses.pm = rt.pm4py
    return ToolContext(Deps({"p2p": rt}, ResultStore(tmp_path / "r.sqlite")), "p2p", "th")


async def test_run_analysis_ends_with_the_concrete_pm4py_call_to_make_next(tool_ctx):
    from observe.tools.analysis import run_analysis
    slow = (await run_analysis(tool_ctx, "bottlenecks")).content
    assert "before you answer" in slow.split("Go deeper with pm4py")[0].splitlines()[-1].lower() + slow.split("Go deeper with pm4py")[1].splitlines()[0].lower()
    nxt = slow.split("Go deeper with pm4py")[1]
    assert 'tool="filter_case_performance"' in nxt and '"min_seconds": ' in nxt and 'case_type="purchase_order"' in nxt
    assert 'tool="abstract_variants"' in nxt
    who = (await run_analysis(tool_ctx, "resources")).content
    assert 'tool="discover_working_together_network"' in who.split("Go deeper with pm4py")[1]


async def test_no_pm4py_suggestion_when_pm4py_is_not_wired(tool_ctx):
    from observe.tools.analysis import run_analysis
    tool_ctx.rt.pm4py = None
    tool_ctx.rt.analyses.pm = None
    assert "Go deeper with pm4py" not in (await run_analysis(tool_ctx, "bottlenecks")).content
