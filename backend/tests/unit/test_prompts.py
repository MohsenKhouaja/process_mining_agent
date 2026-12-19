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


def test_system_prompt_keeps_the_sql_text_alone_in_query():
    assert "`query` holds the SQL text and nothing else" in SYSTEM
