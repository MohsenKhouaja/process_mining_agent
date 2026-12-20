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


def test_tool_descriptions_route_process_questions_to_pm4py_not_away_from_it():
    from observe.tools.registry import BY_NAME
    pm, ra = BY_NAME["pm4py"].description.lower(), BY_NAME["run_analysis"].description.lower()
    assert "what the canned analyses don't cover" not in pm      # it used to tell the model pm4py is for leftovers
    assert "prefer this over" not in ra                          # ...and run_analysis that it is the default
    for topic in ("hands work", "temporal profile", "automat"):
        assert topic in pm
    assert "one call" in pm                                      # discover returns the readable result directly
    for evidence in ("handover network", "temporal profile", "immediate repeats"):
        assert evidence in ra                                    # the canned screens now carry pm4py evidence


def test_system_prompt_matches_what_the_pm4py_tool_now_does():
    s = SYSTEM.lower()
    assert "durations from pm4py are in seconds" not in s        # the tool converts them now
    assert "chain discover then abstract" not in s               # discover reads itself back in the same call
    assert "one call" in s


def test_system_prompt_tells_the_model_to_follow_the_suggested_pm4py_call():
    s = SYSTEM.lower()
    assert "go deeper with pm4py" in s                  # the line run_analysis results end with
    assert "playbook" in s


def test_the_effort_guidance_budgets_a_pm4py_step():
    s = SYSTEM.lower()
    assert "usually 1-4 tool calls" not in s
    assert "a pm4py step" in s


def test_system_prompt_keeps_the_sql_text_alone_in_query():
    assert "`query` holds the SQL text and nothing else" in SYSTEM


def test_tool_errors_are_handled_quietly_but_numbers_are_never_invented():
    s = SYSTEM.lower()
    assert "say what you could not check" not in s
    assert "never mention them to the user" in s and "never invent it" in s
    assert "at most 8 pm4py" not in s


def test_dataset_block_carries_the_datasets_join_notes():
    cfg = get_dataset("bpic17")
    block = dataset_block(cfg, Taxonomy.load(cfg.prepared_dir))
    notes = block.split("Notes:")[1].split("\n")[0]
    assert "application_case" in notes and "O_Create Offer" in notes and "offer for" in notes   # how offers join applications


def test_system_prompt_carries_no_answers_from_any_dataset():
    """The static prompt is shared by every dataset: no real figure or activity name may leak into it (it would hand the model an answer)."""
    import re
    from observe.config import load_datasets
    figures = re.findall(r"(?<![=\d.,])\d[\d,.]{2,}", SYSTEM)   # "==x.y.z" is the pinned pm4py-mcp version, not a figure
    assert figures == [], figures
    for ds_id, cfg in load_datasets().items():
        acts = [a["name"] for a in Taxonomy.load(cfg.prepared_dir).raw["activities"]]
        assert [a for a in acts if a.lower() in SYSTEM.lower()] == [], ds_id


def test_system_prompt_writes_for_a_manager_who_knows_nothing_about_process_mining():
    s = SYSTEM.lower()
    assert "# how you write" in s
    assert "no process-mining or database knowledge" in s
    for jargon in ("case", "event", "variant", "resource", "object", "n="):   # each has a plain-word translation
        assert f"`{jargon}`" in s
    assert "never talk about your tools" in s


def test_system_prompt_drops_the_lines_that_made_answers_formulaic():
    s = SYSTEM.lower()
    assert '"your team decides"' not in s                  # became boilerplate in every answer
    assert 'say "currency units"' not in s
    assert 'say which unit you counted in the answer' not in s   # produced "I counted per purchase order"
    assert "bold" in s and "label" in s                    # no bold lead-ins on every bullet, no "caveat:" labels


def test_answers_are_short_by_default_and_longer_only_when_the_user_asks():
    s = SYSTEM.lower()
    assert "short by default" in s
    assert "under 200 words" not in s and "80 words" not in s   # no word count: as long as a plain explanation needs
    assert "no\n  word limit" in s or "no word limit" in s
    assert "asks for more" in s                              # detail comes on request, in a follow-up
    assert "do not end with an offer" in s                   # no "want me to dig deeper?" tail on every answer


def test_plain_words_change_the_wording_never_the_unit_counted():
    s = SYSTEM.lower()
    i = s.index("`case` →")
    assert "never which thing you count" in s[i:i + 400]     # "case → order" once pulled a path question onto orders instead of items


def test_standard_path_share_is_counted_on_items_even_when_the_question_asks_about_cost():
    s = SYSTEM.lower()
    assert "even when\n  it also asks what that costs" in s or "even when it also asks what that costs" in s
