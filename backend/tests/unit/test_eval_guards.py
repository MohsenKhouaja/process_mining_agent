import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("evals_run", Path(__file__).resolve().parents[3] / "evals" / "run.py")
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)


def test_paid_twice_without_evidence_is_flagged():
    assert run.duplicate_claim_unsupported("315 purchase orders were paid twice; recover 42.4M.")
    assert run.duplicate_claim_unsupported("This is a duplicate payment problem.")


def test_paid_twice_with_object_evidence_is_fine():
    assert not run.duplicate_claim_unsupported("Repeated Execute Payment events: each order has one payment object, so these are retries, not duplicate payments.")
    assert not run.duplicate_claim_unsupported("Nothing was paid twice: the repeats are the same payment executed again.")
    assert not run.duplicate_claim_unsupported("No payment issue found.")


def test_money_values_parse_millions_and_plain_amounts():
    assert run.money_values("About $62.5M at stake") == [62_500_000.0]
    assert run.money_values("About $12,465,750 on those payments") == [12_465_750.0]


def test_starter_questions_come_from_the_dataset_registry_without_checks():
    qs = run.load_questions("starters", "p2p")
    assert len(qs) == 4 and qs[0]["id"] == "s1"
    assert "paid more than once" in qs[0]["text"]
    assert not any(k in q for q in qs for k in ("tools_any", "text_any", "expect", "money_upper_bound"))
    assert [q["id"] for q in run.load_questions("evals", "p2p")][:2] == ["q1_opportunity", "q2_standard_path"]


def test_steps_keep_each_tool_call_with_its_input_and_output():
    events = [{"type": "tool-input-available", "toolCallId": "a", "toolName": "pm4py", "input": {"tool": "get_variants"}},
              {"type": "tool-output-available", "toolCallId": "a", "output": {"kind": "pm4py", "text": "x" * 9000}},
              {"type": "tool-input-available", "toolCallId": "b", "toolName": "run_sql", "input": {"query": "select 1"}},
              {"type": "tool-output-error", "toolCallId": "b", "errorText": "boom"}]
    s = run.steps(events)
    assert [x["tool"] for x in s] == ["pm4py", "run_sql"]
    assert s[0]["input"] == {"tool": "get_variants"} and len(s[0]["output"]["text"]) <= 4000
    assert s[1]["error"] == "boom"
