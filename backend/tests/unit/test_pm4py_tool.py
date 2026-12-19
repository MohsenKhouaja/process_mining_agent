"""The model-facing `pm4py` tool against a scripted pm4py server (no subprocess): what the model gets back from one call."""
import json

import pytest

from observe.config import get_dataset
from observe.mcp.supervisor import McpResult
from observe.results.store import ResultStore
from observe.tools.base import DatasetRuntime, Deps, ToolContext
from observe.tools.pm4py import pm4py


SNA = {"sna_id": "sna-1", "log_id": "log-res", "metric": "handover", "num_resources": 3, "num_connections": 4}
SNA_TEXT = ("Social network with 3 resources and 4 connections.\nTop 4 connections by weight:\n"
            "  (unassigned) -> (unassigned)  (weight=0.0401)\n  Ann -> Bob  (weight=0.30)\n"
            "  Bob -> (unassigned)  (weight=0.10)\n  Bob -> Cy  (weight=0.05)\n")
TPROF_TEXT = ("The temporal profile is a model ...\nFor this process, the model is:\n\n"
              "Approve PO -> Pay :  AVG: 1028148.04 s  STD: 484110.51 s\nCreate PO -> Approve PO :  AVG: 3600.00 s  STD: 60.00 s")


class FakeHandles:
    """Scripted pm4py server behind the HandleManager interface; records every call."""

    def __init__(self, replies):
        self.replies, self.calls = replies, []
        self.base = {"log-base"}

    def is_base_handle(self, handle):
        return handle in self.base

    async def invoke(self, dataset_id, case_type, tool, args, *, need_log, need_ocel, resource_variant=False, timeout=120):
        self.calls.append({"tool": tool, "args": dict(args), "need_log": need_log, "resource_variant": resource_variant})
        r = self.replies[tool]
        return r(args) if callable(r) else r


def ok(payload):
    return McpResult(False, json.dumps(payload), payload)


def ctx_with(handles):
    rt = DatasetRuntime(get_dataset("p2p"), None, None, None, None, handles)  # type: ignore[arg-type]
    return ToolContext(Deps({"p2p": rt}, ResultStore(":memory:")), "p2p", "th")


async def test_discover_network_returns_the_readable_network_in_one_call_without_unassigned():
    h = FakeHandles({"discover_handover_network": ok(SNA), "abstract_sna": ok({"content": SNA_TEXT})})
    r = await pm4py(ctx_with(h), "discover_handover_network", {})
    assert not r.is_error
    assert [c["tool"] for c in h.calls] == ["discover_handover_network", "abstract_sna"]
    assert h.calls[1]["args"]["sna_id"] == "sna-1"
    assert "Ann -> Bob" in r.content and "Bob -> Cy" in r.content
    assert "(unassigned)" not in r.content.split("Ann -> Bob")[0].split("connections by weight")[-1]
    assert "Bob -> (unassigned)" not in r.content


async def test_temporal_profile_comes_back_with_waits_in_days_not_seconds():
    h = FakeHandles({"discover_temporal_profile": ok({"temporal_profile_id": "tp-1", "num_pairs": 2}),
                     "abstract_temporal_profile": ok({"content": TPROF_TEXT, "approx_tokens": 9, "truncated": False, "tool": "x"})})
    r = await pm4py(ctx_with(h), "discover_temporal_profile", {})
    assert h.calls[1] == {"tool": "abstract_temporal_profile", "args": {"temporal_profile_id": "tp-1"}, "need_log": False,
                          "resource_variant": False}
    assert "Approve PO -> Pay :  AVG: 11.9 d  STD: 5.6 d" in r.content
    assert "Create PO -> Approve PO :  AVG: 1.0 h" in r.content
    assert "1028148" not in r.content and "approx_tokens" not in r.content
    assert "in seconds" not in r.content


async def test_a_discovered_id_passed_to_an_abstract_that_reads_the_log_directly_is_ignored_not_rejected():
    # live failure: discover_ocdfg -> abstract_ocdfg(ocdfg_id=...) was rejected as an unexpected argument
    h = FakeHandles({"abstract_ocdfg": ok({"content": "Object type PO: Create -> Approve ( frequency = 5  performance = 7200 )"})})
    r = await pm4py(ctx_with(h), "abstract_ocdfg", {"ocdfg_id": "ocdfg-9", "include_performance": True})
    assert not r.is_error, r.content
    assert h.calls == [{"tool": "abstract_ocdfg", "args": {"include_performance": True}, "need_log": False, "resource_variant": False}]
    assert "mean time = 2.0 h" in r.content


async def test_tools_on_a_handle_are_not_labelled_object_centric_and_the_footer_does_not_invite_wrong_ids():
    h = FakeHandles({"abstract_sna": ok({"content": SNA_TEXT})})
    r = await pm4py(ctx_with(h), "abstract_sna", {"sna_id": "sna-1"})
    assert "object-centric" not in r.content
    assert "can be passed to later pm4py calls" not in r.content


async def test_a_log_id_copied_from_an_earlier_reply_is_replaced_by_the_managed_handle():
    # a base handle we loaded may have expired, and resource tools need the resource variant: let the manager fill it in
    h = FakeHandles({"discover_working_together_network": ok({**SNA, "metric": "working_together"}),
                     "abstract_sna": ok({"content": "Social network with 2 resources.\n  Ann -> Bob  (weight=1)"})})
    await pm4py(ctx_with(h), "discover_working_together_network", {"log_id": "log-base"})
    assert "log_id" not in h.calls[0]["args"] and h.calls[0]["resource_variant"] is True


async def test_a_filtered_log_id_is_kept():
    h = FakeHandles({"describe_log": ok({"num_cases": 10})})
    await pm4py(ctx_with(h), "describe_log", {"log_id": "log-filtered"})
    assert h.calls[0]["args"] == {"log_id": "log-filtered"}


def test_the_tool_schema_names_every_pm4py_tool_the_model_may_call():
    from observe.tools.registry import BY_NAME
    params = BY_NAME["pm4py"].openai_schema()["function"]["parameters"]
    names = params["properties"]["tool"]["enum"]
    assert "discover_handover_network" in names and "discover_temporal_profile" in names and "filter_case_performance" in names
    assert "visualize_dfg" not in names and "load_event_log" not in names


async def test_with_a_read_back_the_discover_bookkeeping_shrinks_to_one_line_and_the_insight_leads():
    h = FakeHandles({"discover_handover_network": ok(SNA), "abstract_sna": ok({"content": SNA_TEXT})})
    r = await pm4py(ctx_with(h), "discover_handover_network", {})
    assert '"sna_id"' not in r.content and "sna_id=sna-1" in r.content
    assert r.content.index("Ann -> Bob") < r.content.index("sna_id=sna-1")


async def test_a_failed_read_back_is_reported_with_the_id_to_retry():
    h = FakeHandles({"discover_declare": ok({"declare_id": "decl-1"}), "abstract_declare": McpResult(True, "boom")})
    r = await pm4py(ctx_with(h), "discover_declare", {})
    assert not r.is_error and "decl-1" in r.content and "abstract_declare failed" in r.content
