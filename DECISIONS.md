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
- Frontend uses assistant-ui's `useExternalStoreRuntime` fed by our own wire reducer, not the LangGraph or AI-SDK runtimes: our stream is AI-SDK-shaped but carries custom parts (status, todos, usage) that the stock adapters drop, and the reducer is unit-testable against the shared fixtures.
- Native `<select>` for the dataset picker and `<details>` for collapsibles (accessible, no extra dependency).
- No browser automation was run on the UI (per the build rules), so the look and the client-side hydration were not visually verified here; they were checked by typecheck, lint, production build, and SSR + proxy curls only.
- AWS: the default VPC had no subnets, so one default subnet was created in us-east-1a (listed in DEPLOY.md). The instance has no IAM role, so the OpenRouter key was read from SSM locally and pushed to a mode-600 env file over SSH.
- Backend served over plain HTTP on port 8000 (no domain, no TLS); the shared secret protects `/api/*` and only the Vercel route handler sends it.
- Vercel Authentication (deployment protection) was turned off on the `contextpath-observe` project so the demo URL is public, as CLAUDE.md intends.
- One Elastic IP is kept so the Vercel env var stays valid across stop/start.
- Frontend redesign: the visual idea is "a ledger for process data": cool paper, ink-navy primary (buttons, user messages), one signal orange (chart slot 2's hue) reserved for "this is where it leaks" marks. Fonts kept (Bricolage Grotesque display, Hanken Grotesk body, JetBrains Mono for eyebrows and figures): they already avoid the generic faces and the display face carries the hero at large sizes.
- Landing lives at `/` as static server components; the chat moved to `/app`. The hero and the example section draw recorded fixture output with the real chart components instead of screenshots or invented numbers, labelled "Example output" and "recorded output from the simulated Order Management log".
- Landing copy never names the real companies behind the BPI logs and says none is a customer of the project; simulated companies use dashed, muted cards and real logs a solid card with a blue rule, so the real/simulated split is visible without reading.
- Chart cards use a Chart/Table segmented toggle; horizontal bars size their label column to the chart's width and wrap labels onto two lines, so category names stay readable at 390px. Stat tiles use a coloured left rule per lever (labor, cash, count, time) instead of boxes.
- `/app?dataset=<id>` deep link from the landing page: read once on boot, then removed from the URL; it wins over a saved conversation unless it names the same dataset (`lib/boot.ts`).
- Conversation history: the browser stores only ids (`observe-history`, newest first, max 50, old `observe-thread` key migrated); titles and times come from `GET /api/threads?ids=`, whose 404/405/network failure is treated as "no summaries", never an error. Ids the server no longer knows are dropped from the list (never the open one, and only when the list call returned something).
- History UI: sidebar from `lg`, native `<dialog>` drawer below (focus trap and Escape for free). "Remove from this device" is local only and says so in its tooltip and a help line. The active pointer stays separate from the list so "New conversation" then reload still opens blank, as before.

- pm4py MCP tools handed to the model (user decision, 2026-12-19): one generic `pm4py(tool, args, case_type)` tool over the pinned server's 67 tools; 18 are denied
  (9 visualize_* = no process diagrams, file writers/readers, load_* because we load logs, ping, get_cycle_time which returns 0.0 on our logs); the rest (49) are listed in the
  system prompt from a snapshot (`backend/src/observe/mcp/pm4py_tools.json`, refresh with `python -m observe.mcp.pm4py_catalog --refresh`). log_id/ocel_id are injected from `case_type`
  and the dataset's OCEL file; resource tools get a `flat_<ct>_res.parquet` where a missing resource is "(unassigned)" (pm4py crashed on nulls). 8 pm4py calls per question.
- Conformance by token replay on a model discovered from the same log fits ~99.8% of cases, so the prompt forbids headlining it as compliance.
- `.gitignore` had `datasets/`, which also hid the source package `backend/src/observe/datasets/`; now `/datasets/` (prepared data only).
- History: `GET /api/threads?ids=` returns summaries for the ids the browser remembers; there is no way to list other people's chats.
- Frontend `pm4py` step: drawn like the SQL step (collapsed row, label "pm4py · <tool with spaces> · per <case type>", expands to a monospace scroll box with an "Output shortened." note when truncated); a failed call uses the generic tool-error row. A result whose `kind` the UI does not know is shown as a plain step instead of "Unreadable result", so new backend artifacts cannot break a message (`isUnknownKind`, `KNOWN_KINDS` derived from the schema union).
- Rework analysis now adds "Repeats vs distinct money objects" (events vs distinct payment/invoice objects, amounts summed over distinct objects) for money objects that are not case notions; the dataset prompt lists every table with its columns; system prompt: a repeated event is not a repeated object, cost the problem you named, state the base of percentages. Eval guards: p2p money upper bound 58,785,600 and a "paid twice without evidence" check; Q6 text check accepts honest "can't give a currency figure".
- Haiku 5.5 re-run after these fixes (p2p, bpic19, container; 18 questions, about $0.03): 16/18 on mechanical checks (the two misses were the too-strict Q6 regex, since widened). P2P now reports 315 POs / 394 extra events / 188 distinct payments / 12,465,750 currency units, "retries, not a second payment".
- GLM 5.2 single run (not kept as the model): 11/18, about $0.46, mainly SQL schema guessing; see the earlier report. Open problem: malformed `run_sql` arguments, written up in `TOOL_ARGS_PROBLEM.md`.
- 2026-12-19: Prompt now states the sole goal (rank automation candidates by cost) and routes handover/temporal-profile/conformance/object-centric questions to pm4py first. Live Haiku eval (p2p, bpic19, container, 18 questions, $0.04): 18/18 pass but only 1 pm4py call (was 0), so wording alone barely moves Haiku; next lever is wiring pm4py into the canned analyses themselves.
