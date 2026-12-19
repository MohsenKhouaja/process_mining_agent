# Decisions made without the user (one line each, with the reason)

- Seams for TDD = the table in AGENT_DESIGN §11 (user away, so no confirmation round). Reason: they are already agreed in the plan.
- Python 3.12 via uv for the backend (`backend/`). Reason: the machine default is 3.14, and the pinned MCP servers/duckdb wheels target 3.12.
- Prepared datasets are written to `datasets/<id>/` (gitignored build output), not committed. Reason: rebuilt from the raw files in one command; raw data is not in git.
- The raw OCEL tables are not copied into a `raw` schema in `ocel.duckdb`. Reason: the model never queries them and it keeps the file small.
- Object-type, attribute and column names are canonical snake_case (`purchase_order`, `credit_amount`); SAP field-code suffixes are stripped on P2P. Reason: readable SQL for the model, identical conventions across datasets.
- `activity_rank` (tie-break for equal timestamps) = dense rank of an activity's mean relative position in its cases. Reason: deterministic and sensible, simpler than "position in the top variant" and gives the same intent.
- Variant count on OM items is pinned at 255 (our deterministic order). Reason: AGENT_DESIGN says recompute and pin.
- Suspect timestamps = more than 3 years from the median event time. Cases containing one get `case_suspect` and are left out of the flat Parquet log (used for durations). Reason: BPIC19 has bogus 2008 dates (45 events); the data shows year 2008 rather than 1948.
- BPIC17 trim: key the 1-in-30 sample on the event attribute `case` (the application name), plus one whole extra case to make sure the rare 26th activity appears. Result: 40,815 events, 1,065 applications, all 26 activities. Case notion `application` is derived from that attribute (`case_types.from_attribute`). Reason: Offer and Workflow events do not link to Application objects.
- BPIC19 keeps both `po_item` (default, the original XES case) and `po` as case types. Reason: line-item flow is the natural unit; PO is the money owner.
- Backend pins `duckdb==1.5.6`, the version inside mcp-server-motherduck 1.1.1. Reason: a file written by DuckDB 2.x (storage v69) is unreadable by the MCP (max v68); verified by running it.
- Taxonomy digest goes into the system prompt every turn (no `taxonomy_digest_sent` flag): simpler, cached by the provider.
- `cost_model` has no `filter_sql` parameter (skipped; assumptions + activity lists cover the demo questions).
- UI message parts are stored in our own sqlite as `{type:"tool", toolCallId, toolName, input, output|errorText, state}`.
- MotherDuck servers start lazily per dataset (memory on a 2 GB instance); pm4py + first dataset start eagerly.
- Fixture resultIds are deterministic and normalised so contract fixtures regenerate byte-identically.
- Served datasets: all six; MotherDuck is lazy (~130 MB each) plus pm4py (~270 MB); instance gets a 2 GB swapfile as a safety net.
- Evals are mechanical only in the smoke pass (regex + tool-trace + Q6 money upper bound); the LLM judge is left out.
