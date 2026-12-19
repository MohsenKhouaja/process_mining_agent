from observe.config import get_dataset
from observe.graph.prompts import SYSTEM, dataset_block
from observe.taxonomy import Taxonomy


def test_dataset_block_lists_the_real_tables_and_columns_so_the_model_need_not_guess():
    cfg = get_dataset("p2p")
    block = dataset_block(cfg, Taxonomy.load(cfg.prepared_dir))
    assert "event_objects(event_id, object_id, object_type, qualifier)" in block
    assert "case_events_purchase_order(" in block and "seq" in block
    assert "payment_current(object_id, amount, payment_method)" in block
    assert "event_object " not in block                                    # the table the model kept inventing


def test_system_prompt_separates_repeated_events_from_duplicate_objects():
    s = SYSTEM
    assert "distinct payment" in s or "distinct money objects" in s
    assert "never multiply" in s.lower()
    assert "state the base" in s.lower() or "denominator" in s.lower()
    assert "price the problem you named" in s.lower() or "same problem you named" in s.lower()


def test_system_prompt_sends_process_questions_to_pm4py_first():
    s = SYSTEM.lower()
    assert "pm4py first" in s
    for topic in ("handover", "temporal profile", "object-centric", "organisational roles"):
        assert topic in s
    assert "open-ended" in s and "at least one pm4py" in s   # "what should we automate / where is money leaking"
    assert "(unassigned)" in SYSTEM                          # placeholder resource, never a finding


def test_system_prompt_states_the_one_goal_automation_and_cost():
    head = SYSTEM[:900].lower()
    assert "sole goal" in head
    assert "automat" in head and "cost the most" in head
    assert "rank" in SYSTEM.lower()          # answers rank candidates, they do not just describe the process
