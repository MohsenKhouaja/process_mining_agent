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
