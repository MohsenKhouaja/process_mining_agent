import pytest

from observe.mcp.pm4py_catalog import DENY, Catalog


@pytest.fixture(scope="module")
def cat():
    return Catalog.from_snapshot()


def test_snapshot_is_the_whole_pinned_server(cat):
    assert cat.server == "pm4py-mcp==0.4.1"
    assert len(cat.all) >= 60
    assert "discover_dfg" in cat.all and "visualize_dfg" in cat.all


def test_exposed_set_drops_diagrams_file_access_and_broken_tools(cat):
    names = set(cat.exposed)
    assert not any(n.startswith("visualize_") for n in names)
    for n in ("render_report", "export_log", "export_ocel", "list_workspace", "load_event_log", "load_ocel", "set_domain_context", "get_cycle_time"):
        assert n not in names and n in DENY
    assert {"discover_dfg", "abstract_dfg", "discover_handover_network", "conformance_token_replay", "discover_ocdfg", "get_variants"} <= names
    assert len(names) >= 45


def test_every_denied_tool_has_a_reason(cat):
    assert all(DENY[n] for n in DENY)


def test_prompt_block_lists_every_exposed_tool_compactly(cat):
    block = cat.prompt_block()
    for n in cat.exposed:
        assert f"{n}(" in block
    assert len(block) < 14_000
    assert "log_id" not in block.split("discover_dfg(")[1].split("\n")[0]  # handles we inject are not the model's problem


def test_validate_accepts_injected_handles_and_rejects_the_rest(cat):
    assert cat.validate("discover_dfg", {}) is None                       # log_id is injected
    assert cat.validate("abstract_dfg", {"include_performance": True}) is None
    assert "Unknown pm4py tool" in cat.validate("visualize_dfg", {})
    assert "Unknown pm4py tool" in cat.validate("discover_dgf", {})       # typo
    assert "dfg" in cat.validate("discover_dgf", {})                      # ...with a suggestion
    err = cat.validate("conformance_token_replay", {})
    assert "petri_id" in err and "discover_petri_net" in err              # missing a model handle: say how to get one
    assert "bogus" in cat.validate("discover_dfg", {"bogus": 1})


def test_prompt_block_says_discover_reads_back_and_does_not_pair_abstracts_that_read_the_log(cat):
    block = cat.prompt_block()
    assert "Discover, then read it back" not in block
    line = next(ln for ln in block.splitlines() if ln.startswith("- discover_handover_network("))
    assert "readable" in line or "read back" in line
    reads_log = next(ln for ln in block.splitlines() if ln.startswith("- abstract_dfg("))
    assert "dfg_id" not in reads_log


def test_normalize_drops_stray_model_handles_only_for_tools_that_read_the_log(cat):
    assert cat.normalize("abstract_dfg", {"dfg_id": "d1", "include_performance": True}) == {"include_performance": True}
    assert cat.normalize("abstract_sna", {"sna_id": "s1"}) == {"sna_id": "s1"}            # its handle is its input
    assert cat.normalize("discover_dfg", {"bogus": 1}) == {"bogus": 1}                    # not an id: still rejected by validate
