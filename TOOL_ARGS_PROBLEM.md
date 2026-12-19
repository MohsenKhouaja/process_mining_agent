# Tool-argument problem: malformed `run_sql` arguments (hand-off for a fix session)

Written 2026-12-19. Model in all "live" evidence: `anthropic/claude-haiku-5.5` via OpenRouter.

**Status (2026-12-19): fixed and checked live.** Re-run on Haiku 5.5, 6 questions x om/p2p/container/bpic19
(`evals/out/haiku3_*`, $0.038 total): 24/24 PASS, 20 `run_sql` calls, **0 errors** (before: 33 calls, 9 errors).
Zero strict-JSON failures; one repair, on container. The raw text of that call settles the root cause: the provider
sent strictly valid JSON `{"query": "...FROM c\" purpose>Break down deviating containers..."}`, so the model ran past
the end of `query` in its native tool format. The model also emitted `query` before `purpose`, even though the schema
now lists `purpose` first. That input is fixture `C_xml_tail_noquote`.
- Instrumented: `graph/nodes.py::_checked_args` parses the streamed text strictly, logs non-strict JSON and every
  repair with the raw text (WARNING, logger `observe.graph`), and counts them in `data-usage`
  (`argParseFailures`, `argRepairs`, `argErrors`).
- Repair: `tools/args.py::repair_run_sql_args` splits a swallowed `purpose` (JSON, `k="v"` and `"k">v` shapes) out of
  `query` (and the reverse) and strips a stray trailing `"`, only when the shape is unambiguous. All 8 stored inputs
  (cases A-D) are golden fixtures in `backend/tests/unit/fixtures/bad_run_sql_args.json`. After repair, 7 pass DuckDB
  EXPLAIN on their dataset; the 8th now fails for a real reason (the model guessed `ocel_activity`).
- Arguments that can't be repaired get a tool error and are not charged to `MAX_RUN_SQL` or the repeated-failure count;
  `run_sql` charges its budget only after the structural check passes. `structural_check` rejects an unbalanced quote
  before it appends `LIMIT`.
- Schema/prompt: `purpose` comes first and is optional; `query` is described as "the SQL text only"; one line was added
  to the system prompt.
- Root cause (confirmed by the live re-run above): not a streaming or JSON problem. The model writes past the end of
  the `query` value; the provider encodes that correctly as JSON, so only a repair on the parsed value can fix it.

## One-line summary
In the full agent loop, the model's `run_sql` tool arguments sometimes arrive corrupted: the JSON tail (`", "purpose": "..." }`) ends up **inside** the `query` string, the `purpose` key is lost, and DuckDB rejects the SQL with a `ParserException`. Each such failure burns one of the 6 `run_sql` calls allowed per question (`MAX_RUN_SQL`).

## Evidence
Source: the 25 live answers stored in the live threads DB (copy at `/tmp/claude-1000/s/505344853074/scratchpad/threads_live.sqlite`, may be gone; the live copy is `/opt/observe/state/threads.sqlite` on EC2) and the 18-question GLM run in `evals/out/state/threads.sqlite`.

Live Haiku run: 33 `run_sql` calls, 24 ok, **9 errors**. Classified:

| # | Kind | Count | What the stored input looks like |
|---|------|-------|-----------------------------------|
| A | **Tail swallowed into `query`**, `purpose` key missing | 3 | `query` ends with `\n, "purpose": "Quantify stock-out items..." }` (or `)",\n"purpose": "..."`) |
| B | **Python-kwarg tail inside `query`**, `purpose` missing | 2 | `query` ends with `... SELECT 1 AS x" purpose="placeholder"` and `...urpose="Total and median waiting time per step pair across containers"` |
| C | **Query without `purpose`, ends mid-way** | 1 | `keys == ['query']`, tail `...with and without reminders` and the error is `syntax error at or near "", ""` |
| D | **Stray trailing `"` on the query** | 2 | keys fine; query ends with `"`; our injected ` LIMIT 500` then lands after it → `unterminated quoted identifier at or near "" LIMIT 500"` (p2p) |
| E | Hallucinated table (not an argument problem) | 1 | `events_objects_view does not exist` (container) |

So **8 of 9** errors are argument corruption (A-D), 1 is a genuine SQL mistake. All 8 `ParserException`s mention a `"`-related syntax error.

The GLM 5.2 run had 25 SQL errors, but those were `CatalogException`/`BinderException` (guessed table and column names) plus 4 parser errors with `purpose` present; no tail-swallowing was seen. So the corruption looks Haiku/OpenRouter-specific, or at least much rarer on GLM.

## What I could and could not reproduce
- **Not reproducible in isolation.** `backend`-side probe script `/tmp/claude-1000/s/505344853074/scratchpad/argprobe.py` binds only `run_sql` with `tool_choice="run_sql"`, streams one call, concatenates the raw `tool_call_chunks` args and runs strict `json.loads`. 20 of 20 calls (8 on om with an introspection-ish question, 12 on p2p with a long multi-CTE query full of quotes, apostrophes and `--` comments) produced **strictly valid JSON with both keys present**.
- So the corruption happens only in the real graph: all 7 tools bound (`parallel_tool_calls=False`), long system prompt (~10k chars + dataset block), several prior tool results in the conversation, streaming through `ChatOpenAI` (langchain-openai) to OpenRouter.
- Raw streamed argument text is not stored anywhere (the `tool-input-delta` events are only emitted to the browser, and persisted messages keep only the parsed `input`), so I could not inspect what the provider actually sent in the failing calls.

## Where the code that handles this lives
- `backend/src/observe/graph/nodes.py` (the `root` node, around lines 85-125): streams chunks, emits `tool-input-delta` from `tc["args"]`, then builds calls from **`full.tool_calls`** (LangChain's merged `AIMessageChunk`). The args dict comes from LangChain's lenient partial-JSON parse of the concatenated chunk text, not from a strict parse.
- `backend/src/observe/tools/registry.py`: `RunSqlArgs(query: str, purpose: str = Field(max_length=120))`; the tool lambda uses `kw.get("purpose", "")`, so a missing `purpose` is silently tolerated and the corrupted `query` goes straight to validation.
- `backend/src/observe/tools/sql.py` + `backend/src/observe/sql/validate.py`: sqlglot structural check, injects `LIMIT`, then DuckDB `EXPLAIN` on the read-only MotherDuck MCP. The injected LIMIT is what turns the trailing-`"` case (D) into a confusing "unterminated quoted identifier at ... LIMIT 500" error.
- `backend/src/observe/tools/base.py`: `MAX_RUN_SQL = 6`, `MAX_SAME_SQL_FAILURES = 3`, `MAX_TOOL_CALLS = 14`.

## Working hypotheses (not yet confirmed)
1. **Lenient partial-JSON fallback hides invalid JSON.** If the accumulated args string is not strictly valid JSON (for instance a broken escape sequence earlier in the SQL flips the string state), LangChain's `parse_partial_json` closes the open string and returns a dict in which `query` contains everything up to the end, including the rest of the JSON. That matches A and B exactly (`purpose` gone, tail inside `query`). The open question is **why the provider text is invalid**: model emitting `\"` vs `"` inconsistently, a stray quote at the end (case D), or the OpenRouter streaming layer splitting/merging chunks (e.g. a duplicated or dropped chunk).
2. **Chunk duplication/ordering at the provider.** Case C (`query` truncated, no `purpose`) hints that a chunk may have been lost or the stream ended early.
3. **Tool-choice interplay.** With many tools bound and `parallel_tool_calls=False`, Anthropic-via-OpenRouter may format arguments differently than with a single forced tool; the isolated probe did not reproduce, so this is plausible but unproven.
4. Schema ordering: `purpose` after `query` means the damaged `query` precedes it. Putting `purpose` first (or dropping it) would make the loss less harmful but would not fix the root cause.

## Suggested fix plan (for the next session)
1. **Instrument first (cheap):** in `nodes.py`, accumulate the raw args text per tool-call index and, when a strict `json.loads` of it fails or the parsed dict is missing a required key, log the raw string (WARNING, no secrets) and add a counter to the `data-usage` event. Then run the 6 questions on the 4 datasets (see `evals/run.py`, about $0.05 per dataset on Haiku) and read what the provider actually sent. This turns hypothesis 1-3 into facts.
2. **Strict parse + repair:** parse the concatenated args with `json.loads` first; on failure try a bounded repair (e.g. re-parse after stripping a trailing `", "purpose": "..." }` tail with a regex, or `json_repair`), and if `query` still contains `"purpose"` / `purpose=` text, split it off and recover `purpose`. If repair is not confident, return a clear tool error ("your arguments were not valid JSON; resend `query` and `purpose` as a JSON object") that does **not** count against `MAX_RUN_SQL`.
3. **Make argument corruption cheap:** do not count malformed-argument errors in `run_sql_calls` or `consecutive_sql_failures`; add a unit test with the five stored bad inputs above as fixtures (golden test: corrupted input in, repaired or typed error out, budget unchanged).
4. **Guard the LIMIT injection:** strip a stray trailing quote or reject queries with an unbalanced `"`/`'` before appending `LIMIT`, so error D is reported as "unbalanced quote" rather than a LIMIT parse error.
5. **Prompt/schema:** make `purpose` optional (or first), shorten it, and tell the model to put SQL in `query` only. Consider `strict: true` tool schemas if the provider supports them.
6. **Compare models** on the same 18 questions after steps 1-4; GLM showed no tail corruption but guessed schema names (a separate problem: put the table/column list in the dataset prompt).

## Done-when
- Re-running the 6 questions x 4 datasets on Haiku 5.5 yields no `ParserException` caused by argument corruption, and the raw-args log shows zero strict-JSON failures that were not repaired.
- A unit test covers each of A-D with the real stored examples.
- `run_sql` budget is only spent on well-formed queries.
