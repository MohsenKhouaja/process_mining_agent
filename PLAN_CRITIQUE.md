# Plan critique: Observe-step agent (pre-build)

An adversarial review of the locked Wayfinder plan (map #1, tickets #2–#12, repo docs). Its job is to find what will break during the TDD build or the demo, not to restyle settled decisions. Each finding gives a **severity**, **what's wrong**, **why it bites**, and **the fix or the decision still needed**.

Companion docs: [`AGENT_DESIGN.md`](AGENT_DESIGN.md) (backend implementation detail) and [`API_CONTRACT.md`](API_CONTRACT.md) (the agent↔frontend wire contract). Both assume the fixes below are accepted. Where a fix changes a locked decision, it is labelled **DECISION NEEDED**.

## How this was checked (evidence, not opinion)

Everything below marked *verified* was run or read on 2026-12-18:

- **Data:** both SQLite files in `data/` were opened with `sqlite3` and DuckDB 2.0.1 from `.venv`.
- **pm4py:** pm4py 2.7.23.17 from `.venv` was run on Order Management (OM), flattened on `items`, with memory and timings measured.
- **pm4py MCP source:** `azizketata/pm4py-mcp` at HEAD, read via `gh api`: `registry.py`, `server.py`, `tools/stats.py`, `ocel_io.py`, `io.py`, `conformance.py`, `org_mining.py`, `discovery.py`.
- **MotherDuck MCP source:** `motherduckdb/mcp-server-motherduck` v1.1.1 at HEAD: `server.py`, `database.py`, `__init__.py`, `pyproject.toml`.
- **Prior work:** the prototype `prototype/pm4py-mapping:prototypes/pm4py-mapping/extract.py` and `research/posthog-sql-workflow.md`.
- **PostHog code:** `posthog/ee/hogai/core/agent_modes/executables.py` and `tools/todo_write.py`, for the loop and tool-cap patterns. These are learned from, not copied.

Things I could **not** verify offline are marked *(verify)*, together with exactly what to check.

---

## Summary table

| # | Sev | Finding |
|---|---|---|
| B1 | **blocker** | The pm4py MCP returns almost none of the 15 data shapes from ticket #6. The prototype computed them in-process with pandas, which the licensing decision forbids. |
| B2 | **blocker** | `flatten_ocel` → `get_variants` through the MCP gives **3,787 variants**, against 286 (sorted) and 276 (prototype). Event order is unsorted, so every MCP metric that depends on order is wrong. |
| B3 | **blocker** | The raw OCEL SQLite schema is hostile to LLM-written SQL. A naive item→order price join gives **$22.7M against a true $4.76M**: the "$25M bug" reproduced on Order Management. |
| B4 | **blocker** | Flatten-on-items inflates order-level facts about 3.8×: 566 reminder events become 2,214 item-case occurrences, and Q3's "n=1,606" is item-cases, not occurrences. |
| B5 | **blocker** | The transport and hosting chain doesn't connect. assistant-ui's LangGraph runtime needs a LangGraph Server. An HTTPS static frontend can't call an HTTP EC2 box. A static Next export has no API routes. |
| B6 | **blocker** | langchain-mcp-adapters' default client is stateless, so it spawns a **new stdio subprocess per tool call** and every pm4py handle is lost. *(verify version)* |
| S1 | serious | The pm4py handle TTL counts from **insertion, not access**. Capacity is hard-coded at 8 with no flag. The "warm cache" reasoning behind the hosting choice is wrong, but the memory fear is overblown (measured ~310 MB peak). |
| S2 | serious | Q2 says "token-replay → % deviating", which contradicts #6's variant-based deviation. Token replay against an Inductive Miner model gives **0% deviating**. |
| S3 | serious | The LLM cost math is about 10× optimistic per conversation. Running the eval set consumes the $10 budget. GLM provider routing on OpenRouter is non-deterministic. |
| S4 | serious | sqlglot's DuckDB dialect coverage is a false-reject risk. The catalog-diff step is redundant with `EXPLAIN`. |
| S5 | serious | MotherDuck MCP: no query timeout by default, a new connection per query, errors arrive as raised JSON, the "top 20 of N" total is unknown past 1,024 rows, and `switch_database_connection` is a global, racy state. |
| S6 | serious | The chart/table contract has gaps: stat tiles with several values, percent-stacked bars, top-20 on time series, naming drift, resultId scope and lifetime. |
| S7 | serious | Switching dataset mid-thread contaminates the model's context. |
| S8 | serious | The eval rubrics are mostly human-judged. Container isn't downloaded. Container's "no resource data" contradicts treating OM employees as resources. |
| S9 | serious | Resource data is partial and multi-valued (OM). P2P resources are departments, not people. The pm4py handover tools need one flat `org:resource`. |
| S10 | serious | A public, unauthenticated chat endpoint means anyone can drain the $10. |
| S11 | serious | Licensing leaks: the kickoff says to *copy* the pm4py-mcp prompts (AGPL text), tests or scripts may `import pm4py`, and "reuse PostHog code during dev" is impossible in a public repo. |
| M1–M9 | minor | P2P labels are already plain English; dataset version and DOI mismatch; `.env` inline comments; Graphviz isn't needed; and others (see the end). |
| T | **blocker** | Nothing defines the repo layout, test seams or the LLM-test strategy. "Final plan assembly" is still "Not yet specified" on map #1. |

---

## Blockers

### B1 — The pm4py MCP does not produce the #6 outputs; the prototype computed them in-process

**What's wrong.** Ticket #6 locked 15 "pm4py output → UI mark" rows, and #9 says "pm4py outputs → backend auto-attaches the chart". But `prototypes/pm4py-mapping/extract.py` builds 13 of the 15 shapes **itself, in pandas**, over an in-process `pm4py.ocel_flattening(...)` dataframe: activity frequency, throughput, histogram, rework, bottlenecks, events per employee, role cut, happy-vs-deviating and so on. Ticket #8 forbids that path in the agent ("never `import pm4py` in-process").

What the MCP actually returns (read from source):

| #6 row | MCP tool | Returns the shape? |
|---|---|---|
| distinct variants, top-8 variants | `get_variants(log_id, top_k=20)` | ✅ `{total_variants, variants:[{trace,count}]}`, but see B2 |
| start/end activities | `get_start_end_activities` | ✅ |
| duration quantiles | `get_case_durations` | ✅ percentiles in seconds. The raw list is deliberately **not** returned, so **no histogram** |
| duration histogram | — | ❌ |
| activity frequency | — | ❌ (only a preview inside `describe_log`) |
| throughput over time | — | ❌ |
| rework % / top repeated activities | — | ❌ |
| happy vs deviating (100% stacked) | — | derivable from `get_variants` (top-1 count / total cases) |
| bottlenecks (mean wait per DF edge + n) | `discover_dfg` returns **only a summary** (edge count, total frequency) and a handle. No frequencies, no performance | ❌ (`discover_temporal_profile` is eventually-follows mean/stdev, with no `n`) |
| events per employee, role cut | org tools need `org:resource` on a flat log (S9) and return SNA summaries | ❌ |
| deviation via conformance | `conformance_token_replay` returns only `mean_trace_fitness` and `num_fit_cases` | ⚠️ not the #6 metric (S2) |

**Why it bites.** The first TDD target after "load the log" is "auto-attach a chart for each canned analysis". As specified, 11 of the 15 have no data source. Whoever builds it will either import pm4py in-process (breaking the license containment) or stall.

**Fix (DECISION NEEDED).** Reword #9's mechanism from "pm4py outputs auto-attach" to "**canned-analysis outputs auto-attach**", where each canned analysis has an engine:

- **DuckDB SQL (our MIT code):** activity frequency, throughput, histogram, rework, bottlenecks (directly-follows wait + n), resource load, role cut, happy-vs-deviating, start/end. These are 10–20-line deterministic SQL over a canonical flattened table (B3). They're testable with golden numbers, fast, and AGPL-free.
- **pm4py MCP:** variants (on a correctly sorted log, B2), duration percentiles, conformance fitness (optional, S2), temporal profile, `abstract_*` prose for the model's reasoning, and handover/SNA when a flat `org:resource` exists (S9).

This keeps pm4py doing what it is for and honours #8. [`AGENT_DESIGN.md` §5](AGENT_DESIGN.md) gives the analysis catalogue with the engine for each row.

### B2 — Event order through the MCP is wrong; variant counts are off by about 13×

**What's wrong (verified).** On OM flattened on `items`:

```
pm4py.get_variants(ocel_flattening(ocel,"items"))                → 3,787 variants   (what the MCP returns)
same, after sort_values([case, time], kind="stable")             →   286 variants
prototype (global unstable sort on time, own groupby)            →   276 variants   (the number in #6 and EVAL_QUESTIONS)
cases with ≥2 events on the same timestamp                       →    66
```

The MCP's `flatten_ocel` stores `pm4py.ocel_flattening(...)` unsorted. `get_variants` and token replay read it in that order. There is no MCP tool to sort a log handle.

**Why it bites.** Any pm4py-MCP number that depends on order is garbage on this dataset: variants, deviation %, conformance and directly-follows. The headline "276 variants · 84.6% off happy path" isn't reproducible through the stack you will actually run, and it isn't even stable across sort algorithms because of the 66 tied cases. An eval that pins "84.6%" will flap.

**Fix.**

1. **Don't use `flatten_ocel` at runtime.** At build time, produce a **sorted, flattened event log per (dataset, case object type)** with DuckDB SQL (no pm4py) and write it as Parquet, with columns `case:concept:name, concept:name, time:timestamp, org:resource, ocel:eid`. Order it `ORDER BY case, time, activity_rank, event_id` so ties break deterministically. Load it with the MCP's `load_event_log(path, format="parquet")`, which runs `pm4py.format_dataframe`. *(verify that `format_dataframe` re-sorts stably by case/timestamp/index in pm4py 2.7.23: make this the first MCP contract test, asserting 286 variants or whatever our SQL says.)*
2. **Pin metric definitions in one place** (`analyses/definitions.md`, and in code). For example: variant = ordered activity sequence after the deterministic tie-break; deviation = 1 − (count of the most frequent variant ÷ cases). Re-derive the eval's expected numbers from *that* code, not from the prototype.

### B3 — The raw OCEL SQLite schema will make the model write wrong SQL; the $25M bug reproduces on OM

**What's wrong (verified).** The OCEL 2.0 SQLite layout is a storage format, not an analysis schema:

- **Activity lives in two places.** It is in `event.ocel_type`, and also in **11 per-activity tables** (`event_PlaceOrder`, …) whose OM columns include a colon column, `"ocel:activity"`. In P2P, the per-activity tables have **no** activity column but do have `resource` and `lifecycle`.
- **Object attributes are versioned change logs.** `object_Items` has **22,977 rows for 7,659 items**: an all-NULL initial row, then one row per changed field (`ocel_changed_field`). `object_Orders` has 4,000 rows for 2,000 orders, and half its `price` values are NULL.
- **Timestamps differ.** They are `TIMESTAMP`-declared text in both files, `YYYY-MM-DD HH:MM:SS` in OM and ISO `…T…Z` in P2P. DuckDB binds both as TIMESTAMP (verified), but the model will keep `CAST`ing.
- **The schemas differ across datasets**, so the model must relearn the layout on every switch.

The demonstration that matters:

```sql
-- true order value (distinct orders)                     → 4,761,910
-- "price of orders, via their items" (naive join)        → 22,704,087   (4.8× inflation)
```

This is the exact class of mistake `PROMPT_NOTES.md` exists to prevent, and the raw schema invites it.

**Why it bites.** Every `run_sql` question becomes a fight with the storage layout: retries, OCEL warnings, cost. Q6, the guardrail question, is the one most exposed. The planned `EXPLAIN` validator won't catch it, because the wrong query is perfectly valid SQL.

**Fix (DECISION NEEDED; fills the "SQLite feeds both" gap).** Add a **build-time `prepare_dataset` step** (our MIT Python, using DuckDB only). It reads the OCEL SQLite and writes `datasets/<id>/ocel.duckdb` containing a small canonical schema that is identical across datasets:

```
events(event_id, activity, ts, resource NULLABLE)          -- one row per event
event_objects(event_id, object_id, object_type, qualifier)  -- E2O
objects(object_id, object_type)
object_attributes(object_id, object_type, attribute, value_num, value_text, valid_from)  -- long form, all versions
<type>_current(object_id, <attr…>)                          -- one row per object, latest non-null value per attribute (e.g. orders_current(object_id, price))
o2o(source_id, target_id, qualifier)
case_events_<case_type>(case_id, event_id, activity, ts, resource, seq)   -- the flattened, deterministically ordered table (B2)
```

The MotherDuck MCP opens this file read-only. Its runtime constraints make the alternative impractical: views can't be created in read-only mode, and its default ephemeral connections re-open the file per query. The same build step writes the Parquet logs for pm4py (B2), so both engines see exactly one flattening. The raw tables stay available under a `raw` schema for power questions. The schema tool documents **grain** per table ("one row per order") so the model knows which joins fan out. [`AGENT_DESIGN.md` §4](AGENT_DESIGN.md) has the exact DDL plan.

### B4 — Flatten-on-items vs per-order questions: convergence inflates order-level facts

**What's wrong (verified).** #6 flattened on `items` "for the true end-to-end view" and made "per-item, stated in UI" the unit. But several demo questions are about **order-level** activities and money:

```
payment reminder events                       566
orders with ≥1 reminder                       443
item-cases that contain a reminder          1,713   (2,214 occurrences)
mean items per order                          3.83
```

EVAL Q3 expects "delivered → first payment reminder ~14d (**n=1,606**)". That n counts item-cases. A business reader hears "1,606 reminders". There were 566. Q6 sizes receivables "with real avg order value". Doing that on the items flattening multiplies money by about 3.8× (B3's $22.7M). Rework % on items counts one order's reminder loop once per item. This is the textbook OCPM convergence/divergence problem, and it lands squarely on the guardrail question.

**Fix (DECISION NEEDED: a refinement of #6, not a reversal).** Every canned analysis takes an `object_type` (case notion) parameter. Each dataset config declares a default per *question family*:

| family | OM case type | why |
|---|---|---|
| fulfilment flow, rework of picking/delivery, end-to-end variants | `items` (#6 default) | all 11 activities |
| payment, reminders, money, receivables | `orders` | order-level activities and price |
| delivery failures | `packages` | `failed delivery` is per package |

Money is always aggregated over **distinct objects of the type that owns the attribute** (`orders_current.price` summed per order). The prompt states this, the cost tool enforces it, and a test pins it. Re-pin Q3's expected values on `orders` (or label n "item-cases") and Q6's on `orders`. The UI caption always states the unit (already locked).

### B5 — The transport and hosting chain doesn't connect end to end

**What's wrong.** Four locked or semi-locked choices don't compose:

1. **The frontend targets assistant-ui's LangGraph runtime** (`frontend-prompt.md`). That runtime talks the **LangGraph Server API** (`/threads`, `/runs/stream` via `@langchain/langgraph-sdk`). A plain Python process running a compiled `StateGraph` doesn't serve that API. The usual options are `langgraph dev`, which is in-memory and meant for development, and the LangGraph Platform/standalone server. As of my knowledge the standalone server needs Postgres and Redis plus a LangSmith/licence key for production use. *(verify current self-host terms at docs.langchain.com before deciding)* That's a lot on a 2 GB box, and a vendor dependency the plan never discussed.
2. **The frontend is on S3+CloudFront (HTTPS) and the backend on EC2 in a public subnet** with no ALB and no TLS mentioned (#11). Browsers block HTTPS-page → `http://<ec2-ip>` calls (mixed content). That makes it a hard demo failure.
3. **"Next.js App Router" plus "static S3 export".** `output: 'export'` drops route handlers. The assistant-ui LangGraph templates use a Next API route as a proxy to keep the backend key server-side. #3 also offered "same box" hosting, so it contradicts #11.
4. **Streaming through CloudFront.** If CloudFront fronts the API, the default origin response timeout is 30 s (configurable, raisable on request), and a quiet period during a slow tool call can cut an SSE stream *(verify current limits)*.

**Why it bites.** The frontend session will build against the LangGraph runtime and mock a LangGraph stream. The backend session will build a LangGraph library app. They meet in milestone 3 and nothing connects. Then the deployed demo fails on mixed content.

**Fix (DECISION NEEDED).** [`API_CONTRACT.md`](API_CONTRACT.md) is written for this recommendation:

- **Backend:** FastAPI plus LangGraph *as a library* (`graph.astream(..., stream_mode=["messages","updates","custom"])`) plus a checkpointer (`langgraph-checkpoint-sqlite` on disk). No LangGraph Server.
- **Wire:** one SSE endpoint emitting the **AI SDK UI-message-stream parts** (`text-delta`, `tool-input-available`, `tool-output-available`, `data-*`, …). assistant-ui supports this through its AI SDK runtime or a thin custom adapter. The adapter seam in `frontend-prompt.md` survives; only the runtime under it changes. *(verify assistant-ui's current recommendation for a non-LangGraph-Server Python backend, per the frontend prompt's own "follow the docs" rule)*
- **TLS and origin:** one CloudFront distribution with two origins: S3 for `/*` and the EC2 box for `/api/*` (custom origin, HTTP to origin is acceptable for a demo). The result is the same origin, so no CORS and no mixed content. Send an SSE keep-alive comment every 10 s and set the origin response timeout to 60 s. The alternative is a domain plus Caddy (auto-TLS) on the box, with the frontend on the box too. Either works; pick one now.
- **Frontend:** Next.js with `output: 'export'`, so no server code in Next.

### B6 — The default MCP client spawns a fresh pm4py process per tool call

**What's wrong.** The natural way to wire MCP into LangGraph is `langchain-mcp-adapters`' `MultiServerMCPClient(...).get_tools()`. As of the 0.1.x line it is **stateless by default**: each tool invocation opens a new `ClientSession`, which for stdio means **spawning a new subprocess**. *(verify against the version you pin: read `MultiServerMCPClient.get_tools` and `load_mcp_tools(session=None)`)* With pm4py-mcp, that means every call starts with an empty registry, so `load_ocel` → `flatten_ocel` → `get_variants` fails with `HandleNotFound` on the second call. It also costs about 2.2 s of pm4py import per call (measured).

**Fix.** Own the sessions. In FastAPI's lifespan, open long-lived `ClientSession`s (via `async with client.session("pm4py")`, or the `mcp` SDK's `stdio_client` directly), keep them for the process lifetime, and wrap them in our own `McpSupervisor` with a per-server lock, health pings and restart. The model never sees raw MCP tools; our wrapper tools call the sessions (#2 already says not to expose raw `execute_query`, and the same applies to pm4py). Details in [`AGENT_DESIGN.md` §7](AGENT_DESIGN.md).

---

## Serious

### S1 — pm4py MCP cache realities: TTL counts from insertion, capacity is hard-coded, memory is fine

**Verified in `registry.py` and `server.py`:**

- `_Entry.inserted_at` is set on `put` and **never refreshed on `get`**. A handle dies 60 minutes after creation **even while it's in use**. "Always-on keeps the 1 h cache warm" (#3, #11) is false: an always-on box still loses every handle hourly.
- `registry = LogRegistry()` uses capacity 8 with **no CLI flag or environment variable**. "Trim the handle cache to ~3–4" (#11) requires patching AGPL code. Running a *modified* AGPL program as a network service triggers §13's source-offer duty. Don't do that.
- The registry is **one per process, shared by every conversation**. Each discovery call adds handles (`discover_dfg`, `discover_petri_net`, temporal profile …), so two concurrent users can evict each other's logs.
- **Memory is not the problem.** Measured peak RSS for a pm4py process doing import → load OM → flatten → IM + token replay (twice) → temporal profile was about **310 MB**, and each step is ≤0.7 s. Agent (~150 MB) + two MotherDuck MCPs (~80 MB each) + pm4py (~310 MB) fits comfortably in 2 GB. Keep the swap file as cheap insurance, but drop "made safe via cache-trim".

**Fix.** A `HandleManager` in our code owns handle lifecycle. `ensure_log(dataset, case_type)` returns a live `log_id`; on `HandleNotFound` it transparently re-runs `load_event_log` (about 1 s), retries once and records a metric. Preload the default case types at startup. The model never sees handles. Discovery tools that mint handles are called only by our wrappers, which read what they need and let those handles age out. The always-on box decision is still fine (simple, no cold start); just stop treating cache warmth as its justification.

### S2 — Q2's "token-replay → % deviating" contradicts #6 and gives about 0%

**Verified:** Inductive Miner at noise 0 → token replay says **7,659/7,659 fit (0% deviating)**, because IM guarantees perfect fitness on its own log. Noise 0.2 gives 352/7,659 (4.6%). Neither is 84.6%. The MCP's token replay returns only `mean_trace_fitness` and `num_fit_cases`, so the rubric's "names the top deviation patterns" can't come from it. The 84.6% in EVAL Q2 is #6's variant-based definition. #11's "prefer token replay over alignments" is fine for memory, but irrelevant to this metric.

**Fix.** Q2 uses the #6 definition (deviation = off the most frequent variant, a config knob). Top deviation patterns come from the variants list, as diffs against the happy path. Token replay becomes optional: an extra "model fitness" figure with an explicit noise threshold, never the headline. Update `EVAL_QUESTIONS.md` Q2's "Answered by" line.

### S3 — LLM cost math is optimistic; evals eat the budget; GLM routing is non-deterministic

**What's wrong.** #5 assumes about 50k input / 5k output **per conversation** (about $0.04 → about 240 conversations on $10). A ROOT⇄TOOLS loop re-sends the whole context on every iteration. A realistic demo question looks like this:

- **Fixed prompt:** system prompt + PROMPT_NOTES + 6 tool schemas ≈ 6–8k tokens.
- **Tool calls:** about 8 (todo, schema, 3–4 analyses, 1–2 `run_sql` with one retry, cost), so about 9 LLM calls with context growing from about 10k to about 22k.
- **Per question:** about 150k input and 5–10k output, more if GLM's reasoning tokens are on, because reasoning bills as output.

At roughly GLM-4.6 list prices (about $0.4–0.6 per M input, about $1.75–2.2 per M output; *verify on openrouter.ai today, since a newer GLM likely exists by Dec 2026*), that's **about $0.07–0.12 per question and about $0.3–0.5 per 4-question conversation**. That means 20–30 conversations, not 240. #3's "Sonnet about $0.22/conversation" is about 5–10× low: about $0.5 per question before caching. One full eval run (6 questions × OM + P2P + Container = 18 questions) costs about $1.5–2 on GLM and about $8–10 on Sonnet. **A single Sonnet eval run is the whole budget.**

OpenRouter also routes GLM across several upstream providers, with different quantization, tool-call parsers and caching. Without pinning, the eval measures a different model on different days.

**Fix.**

- **Re-baseline in #5:** about $0.10 per question on GLM. Budget the $10 as roughly $3 dev, $4 eval (about 2 full runs), $3 demo.
- **Pin the provider** in the request: `provider: {order:[<one>], allow_fallbacks:false, require_parameters:true}`. Log `usage` (OpenRouter returns cost per request with `usage:{include:true}`).
- **Hard per-turn cost ceiling** in agent state (see S4/budget in AGENT_DESIGN §6), plus an **OpenRouter per-key credit limit** as the absolute backstop.
- **Never hit a live LLM in the TDD loop.** Unit tests use a scripted fake chat model (`langchain_core` fake models). Replay tests use recorded responses (VCR-style cassettes). Live evals are a manual `make eval`.
- **Context hygiene:** compact old tool results to one-line summaries after their turn (charts go by resultId anyway, per #10 point 4), and cache the schema-tool result in state so it isn't re-fetched every question.
- **Fallback switch:** the "Sonnet one config-string away" needs Anthropic prompt caching to be affordable. Through OpenRouter that needs `cache_control` breakpoints on content blocks. PostHog's last-message cache breakpoint is a pattern worth reimplementing, but it is Anthropic-message-specific and does nothing for GLM.

### S4 — Validate-before-execute: sqlglot is the weak link, and the catalog diff is redundant

**Verified:** DuckDB `EXPLAIN` through a read-only connection over these files binds names and returns located, helpful errors:

```
Binder Error: Referenced column "nope" not found in FROM clause!
Candidate bindings: "ocel_id", "ocel_time", "ocel:activity"
LINE 1: EXPLAIN select nope from om.event_PlaceOrder
```

That already *is* the "catalog diff with nearest match", and it comes from the authority.

**What's wrong.** The locked order, sqlglot parse → catalog diff → `EXPLAIN` → execute, puts sqlglot in front as a **gate**. sqlglot's DuckDB dialect lags DuckDB. Plausibly fragile constructs include FROM-first `FROM t SELECT …`, `GROUP BY ALL`, `QUALIFY`, `PIVOT/UNPIVOT`, list lambdas (old `x -> …` vs the newer `lambda x: …`), `COLUMNS(*)`, `ASOF JOIN`, `arg_max`, struct and list literals, `SUMMARIZE`, `strftime` variants and the `"ocel:activity"` identifier. A false parse error **rejects a valid query** and makes the model "fix" correct SQL, which is the worst failure mode for a no-fixed-cap retry loop. The catalog diff duplicates `EXPLAIN`'s binder but is weaker: it doesn't understand CTE aliases, `SELECT *` expansion or table functions. Also note that **the MCP pins `duckdb==1.5.6`** while `.venv` has 2.0.1. Error text and `EXPLAIN` behaviour must be tested against 1.5.6.

**Fix (refines #10 without reversing it).**

1. sqlglot becomes **advisory and structural only**. It enforces a single statement, a SELECT/WITH/EXPLAIN-only root, and no `ATTACH/COPY/INSTALL/LOAD/PRAGMA/SET`. It extracts identifiers and string literals for the OCEL warnings, and injects `LIMIT` if none is present. **If sqlglot fails to parse but `EXPLAIN` succeeds, proceed** (log it). If both fail, return DuckDB's error, which is the better-located one.
2. **Drop the separate catalog diff.** Its job is done by `EXPLAIN` (names) and the OCEL warning (values).
3. **The first TDD test** is a 30-query DuckDB-dialect matrix run through `validate()` against the MCP's DuckDB version. Those 30 queries are the ones the analyses and prompts actually use, so a sqlglot regression is caught on upgrade.
4. **Retry.** Keep "no per-query counter" (#10). Add the per-turn hard caps from AGENT_DESIGN §6: a `run_sql` ceiling, a consecutive-identical-failure guard and a cost ceiling. Unbind tools on the cap, the pattern PostHog uses with its root tool-call limit. Learn the pattern, don't copy the code.

### S5 — MotherDuck MCP v1.1.1 realities the plan didn't account for

All verified in source:

- **`--query-timeout` defaults to `-1` (disabled).** A runaway cross join hangs the tool forever. Set `--query-timeout 20`.
- **`--db-path` defaults to `:memory:`, and in-memory databases are always writable.** Always pass the file path.
- **Ephemeral connections by default** for read-only local files: `duckdb.connect()` per query, and `--init-sql` re-runs each time. That's fine with the prepared `.duckdb` file (B3). Don't plan on session state (temp views, `SET`).
- **Errors are raised** as `ValueError(json.dumps({success:false,error,errorType}))`. FastMCP turns that into an `isError` tool result whose text is that JSON. Our `run_sql` must parse it; the error class (`BinderException`, `ParserException`, …) is in `errorType`. A timeout arrives as a plain `ValueError` string. Classify both.
- **Truncation.** Results are capped at `max_rows` (fetches `max_rows+1` to detect overflow) and then trimmed by about 10% at a time to fit `max_chars`. The JSON carries a `warning` string, not a total. **"Showing top 20 of N" can't know N** past the cap. Fix: when a result is truncated, `run_sql` issues `SELECT count(*) FROM (<sql>)` to get N, or reports "≥1,024".
- **`switch_database_connection`** is off by default, and when enabled it is **process-global**. Two threads on two datasets would race. Fix: **one MotherDuck MCP process per dataset** (about 80 MB each). It's simpler than switching and makes cross-dataset leakage structurally impossible.
- **Extensions.** If you query the SQLite file directly, DuckDB autoloads `sqlite_scanner`. That downloads it on first use (it happened during this review into `~/.duckdb`), which fails in a locked-down container. The prepared `.duckdb` file (B3) removes the dependency.

### S6 — The agent↔frontend contract is close, but has holes that block building the two sides independently

From #9, `frontend-prompt.md` and the #6 mapping:

| Gap | Effect | Resolution in API_CONTRACT |
|---|---|---|
| `frontend-prompt.md` lists chart types `bar\|line\|area\|stacked`; #9 lists 9 types | the frontend builds the wrong Zod enum | #9's list wins; the frontend prompt is stale |
| `execute_sql` (kickoff, frontend prompt) vs `run_sql` (#2, #10) | the tool-UI registry keys mismatch | `run_sql` everywhere |
| "100% stacked bar" (#6) but no stack mode in the spec | can't express #6 row 12 | add `stack: "absolute"\|"percent"` |
| `stat` has a single `valueKey`, but Q6 wants "count + conservative $ + assumptions" tiles | can't express a KPI row | `stat` → `tiles:[{valueKey,label,unit,format}]` over a one-row result |
| a "top-20 cap" applied to every type | truncating a 12-month area chart or a quantile line is wrong | cap and sort only categorical types; time series cap at 366 points (bucketed by the backend); histogram and quantiles never capped |
| who computes N for "top 20 of N"; the sort order | inconsistent overflow notes | backend computes it, sorts by the first series descending, and sends `overflow:{shown,total,totalIsLowerBound}` |
| resultId scope and lifetime; does the UI fetch rows or get them inline? | reload loses charts; races | rows are inline in the tool output (capped). resultIds are thread-scoped, persisted in SQLite, and re-fetchable via `GET /api/results/{id}` |
| `render_chart` on a resultId whose columns don't contain `xKey` or `series[].key` | the UI crashes or the chart is blank | the backend validates against stored columns and returns a retryable tool error. The UI still validates with Zod and shows an error card |
| the dataset selector message is unspecified | each side invents one | `datasetId` on every chat request; the thread is bound to a dataset (S7) |
| the empty state is "explicit" but has no shape | — | `status:"empty"` + `emptyReason` |

### S7 — Switching dataset mid-thread contaminates context

The kickoff says switching "reloads the active log … so the agent never mixes two companies' data". The **message history** still holds dataset A's numbers, activity names and resultIds when the model answers about B. That is exactly the cross-dataset hallucination the rule exists to stop. **Fix:** a thread is bound to one dataset at creation. Changing the selector starts a new thread, and the UI says so. This needs no tool and keeps switching out of the model's hands, as locked.

### S8 — Eval rubrics: mostly human-checkable; Container is missing and contradicts OM

- **Checkability.** About a third of the rubric items can be checked mechanically: chart type attached, deviation % within tolerance, unit stated, money ≤ a computed upper bound, cash and labor on separate lines. Most are judgment calls: "ties it to a business cause", "names the workaround in plain words", "distinguishes legitimate repeats from waste". Without a split, "regression harness" means a human reads 18 answers each time. **Fix:** three tiers per rubric item:
  1. **Deterministic trace checks:** which tools ran, which `analysis`/`object_type`, which chart type, the numbers in the final text against golden values computed by our SQL (±tolerance), required tokens (unit), and the money check (any `$` figure ≤ the provable upper bound from summed real amounts; this is how Q6's "$25M" failure becomes mechanical).
  2. **LLM-judge binary criteria**, with a pinned judge model and prompt, run only in `make eval`.
  3. **Human-only spot check** for the demo dry-run.

  [`AGENT_DESIGN.md` §10](AGENT_DESIGN.md) sketches the harness. Also, Q1's "Expected" names one winner per dataset. Accept a set of defensible winners with justification, or it will fail correct answers.
- **Container Logistics isn't downloaded** (datasets.md: "not yet downloaded"), yet it's the "cross-domain generality" test condition. Download and verify it before writing its rubric.
- **The Container contradiction.** Q5 expects "Container → no resource attribute → agent states the limitation". But Container has **Truck, Forklift and Vehicle objects**, and those are resources in exactly the sense OM's `employees` objects are (resources-as-objects via E2O). Either both count as resource data or neither does. Rewrite the rubric: "uses resource-like object types if present (Forklift/Truck utilisation); states there is no *human* resource data".

### S9 — Resource and handover data is partial, multi-valued, and not where pm4py wants it

**Verified on OM:** `employees` link through E2O with qualifiers `sales person` (confirm order), `employee` (pick item, item out of stock, reorder item), `packer` (create package), `shipper` (send package, failed delivery, package delivered) and `forwarder` (send package). The **`place order` and `pay order` events have no employee.** `send package` has **two** (shipper + forwarder). 18 employees, with roles Sales / Shipment / Warehousing in `object_Employees.role` (versioned, B3). P2P has a flat event `resource`, but its values are **departments**, so "who carries the load" is department-level and "handover" means department handoffs.

**Why it bites.** pm4py's org tools need exactly one `org:resource` per event on a flat log. The MCP's `flatten_ocel` doesn't create one. #6 row 15 ("role/handover cut") is actually a count of qualifiers, not handovers. Q5 asks for handovers.

**Fix.** Resource load and handover counts are **SQL analyses** over `event_objects` joined to the employee type. A handover is resource(prev event) ≠ resource(event) within a case, counted per pair. The build step writes `org:resource` into the Parquet log using a declared qualifier priority (e.g. `shipper` > `forwarder`), so pm4py SNA *can* run. The analysis reports **resource coverage** ("62% of events have a resource; place/pay order have none") so the model says it honestly. That is exactly Q5's "says so honestly" clause.

### S10 — Abuse: a public chat endpoint spends your money

A static frontend can't hide a secret, and the backend URL is visible in DevTools. Any visitor or crawler can loop the endpoint until the OpenRouter balance is zero. Then the demo is dead when the person you sent it to clicks the link. **Fix, layered:**

1. An **OpenRouter per-key credit limit** (hard).
2. A **demo access code** typed once and kept in localStorage, sent as `X-Demo-Key`. It is rotatable through SSM.
3. A **per-IP and global rate limit** in FastAPI, e.g. 20 turns per IP per day and 300 per day globally.
4. The per-turn cost ceiling.
5. A **kill switch** environment variable that serves a "demo paused" message.

### S11 — Licensing containment has three leak paths

- **AGPL text.** The kickoff appendix says "Built-in prompts worth copying: `/bottleneck_analysis` …". Those prompts are **AGPL text** in `pm4py-mcp/src/pm4py_mcp/prompts/`. Pasting them into our MIT system prompt makes that file a derivative. **Learn from them; write our own.** Fix the wording in the kickoff when convenient.
- **`import pm4py` creeping into the repo.** `scripts/messiness.py` and the prototype's `extract.py` already do it. Golden-value tests will be tempted to as well. Distributed code that imports pm4py forms an AGPL combined work. **Fix:**
  - Compute golden values with DuckDB SQL.
  - Keep pm4py-importing dev scripts under `tools/agpl/`, with a header saying the directory is AGPL-3.0, or keep them out of the repo.
  - Add a CI check: `grep -rn "import pm4py\|from pm4py" src/ tests/` must be empty.
  - Pin `pm4py-mcp` to an exact version, run it unmodified, and link its source in NOTICE and the UI footer.
- **PostHog.** "Reuse PostHog's code … fine for development" (kickoff) is unworkable with a **public** repo, because every pushed commit is publishing. A coding agent with `posthog/` in its working directory *will* paste from it. **Fix:**
  - Add a `CLAUDE.md`/`AGENTS.md` rule: "never copy from `posthog/`; reimplement patterns in your own words".
  - Add a CI grep for PostHog fingerprints (`MaxTool`, `hogai`, `HogQL`, `AssistantNodeName`, `posthog.` imports) in `src/`.
  - Consider moving `posthog/` outside the repo directory entirely (e.g. `~/study/posthog`), so a `git add -f` or a future `.gitignore` edit can't publish it. The `.gitignore` is already modified and uncommitted in this checkout, which shows how easily it can change.

---

## Minor

- **M1. P2P activity labels are already plain English** in the SQLite (`Create Purchase Order`, `Execute Payment`, …). Map #1's "P2P SAP activity relabeling (a task)" is unnecessary. `datasets.md` and the kickoff describe the JSON/SAP-code edition, not the file on disk.
- **M2. Dataset version and attribution mismatch.** The OM file on disk is 10.5 MB, matching the **v4 record 18376622** (datasets.md), but #8's NOTICE cites **8428112** (v2, whose SQLite the kickoff says is 30.6 MB). Cite the record you ship, and check that `ocel2-p2p.sqlite` is from 8412920.
- **M3. Inline comments in `.env.example`** (`OPENROUTER_MODEL=z-ai/glm-4.6   # dev + demo default`). python-dotenv strips them for unquoted values, but some loaders (some `env_file` parsers, systemd `EnvironmentFile`, shell `source` with quoting) don't, and the model slug would then include the comment. Put comments on their own lines.
- **M4. Graphviz isn't needed.** We never call `visualize_*` (no diagrams, locked), and the pm4py core analyses don't need `dot`. Leave it out of the image (smaller, faster ARM build), and add it back only if a tool errors.
- **M5. AWS free tier.** #3 notes the t4g.small free trial ends 2026-12-31 (today is 2026-12-18). "Covered by free-tier credits" assumes the account actually holds credits. Check the Billing → Credits page before relying on $0.
- **M6. `todo_write` cost on GLM.** Each todo update is a full LLM round-trip. Restrict it to questions needing three or more analyses (PostHog's own guidance has the same threshold), and send todos to the UI as a status panel, not as text.
- **M7. The `EVAL_QUESTIONS.md` reference** to `scratchpad/agent-demo/index.html` points at a session scratchpad that won't exist for other readers. Move anything needed into the repo.
- **M8. "15 outputs" vs "≈6 tools."** Exposing one tool per output would push the model to about 20 tools, which hurts GLM tool selection. AGENT_DESIGN uses **one** `run_analysis(analysis=<enum>, object_type=…)` tool, which keeps the tool count at 6 as #4 intended.
- **M9. Unit mismatch.** `get_case_durations` returns **seconds**, while #6 shapes use days. Normalise in the wrapper and state the unit in the caption.

---

## T — What blocks starting TDD at all

1. **B1–B4 change what the first tests assert.** Which numbers are golden, which engine computes them, and on which case type. Decide those before writing a single test, or the first week's tests encode the bugs above.
2. **B5 changes the frontend's runtime**, so the mock stream must be shaped like the real wire. [`API_CONTRACT.md`](API_CONTRACT.md) includes fixture streams both sides can test against.
3. **No repo layout or test seams yet** (map #1, "Not yet specified"). A minimal proposal, consistent with AGENT_DESIGN:

```
backend/
  pyproject.toml            # langgraph, langchain-openai, fastapi, sse-starlette, sqlglot, duckdb (build step only), mcp, pydantic
  src/observe/
    config.py               # env + dataset registry + price table
    llm.py                  # provider seam (§8)
    datasets/prepare.py     # build step: OCEL sqlite → ocel.duckdb + flat_<type>.parquet  (B2/B3)
    mcp/supervisor.py       # long-lived stdio sessions, restart, locks (B6)
    mcp/handles.py          # pm4py HandleManager (S1)
    sql/validate.py  sql/format.py  sql/warnings.py  sql/errors.py
    analyses/catalog.py     # canned analyses: SQL + pm4py engines (B1)
    results/store.py        # resultId store (sqlite)
    charts/spec.py          # pydantic spec + caps/overflow (API_CONTRACT)
    cost/model.py
    graph/state.py graph/nodes.py graph/build.py
    api/app.py api/stream.py   # FastAPI + SSE encoder
  tests/  unit/ contract/ (real MCP subprocess, marked slow) golden/ (real data files) replay/ (cassettes)
frontend/                   # per frontend-prompt.md, adapter → API_CONTRACT
contracts/                  # JSON Schemas + fixture streams shared by both sides
evals/                      # rubric YAML + runner
```

4. **The first ten red tests,** in order: prepare step row counts (21,008 events; 2,000 orders) → `orders_current.price` sum = 4,761,910 → deterministic flattened variant count (pin whatever our SQL gives) → MCP contract: `load_event_log(parquet)` + `get_variants` matches it → validate() 30-query dialect matrix → MotherDuck error JSON parsed into a typed error → result formatter caps and `(null)` → chart spec validation against result columns → graph loop with a fake model (tool call → tool result → final text) → hard tool-call cap unbinds tools and forces an answer.

---

## Where "reuse PostHog's X" won't port cleanly

| PostHog thing | Port verdict |
|---|---|
| Root loop + tool node + router (fan-out of tool calls) | ✅ pattern ports. Use a single tools node executing calls sequentially (the pm4py MCP is one serial process anyway), not per-call `Send` fan-out, which needs reducers for every state field. |
| Hard tool-call cap that **removes tools** from the model to force an answer | ✅ port the idea. It's the right backstop for "loop-driven retry, no fixed cap". |
| Message conversion and cache-control breakpoints | ❌ Anthropic-message-specific. With OpenRouter/GLM we use OpenAI-format messages, and caching is provider-dependent. |
| `todo_write` prompt | ✅ the idea. ❌ the text: write our own (Enterprise License). |
| `SQLResultsFormatter`, typed errors, located-error shaper | ✅ DB-agnostic, as #2 says. Rewrite from the description, not the file. |
| Taxonomy warning | ⚠️ the PostHog version validates *property/event names* against definitions. In OCEL the important typo surface is **activity literals** (`WHERE activity = 'Pay Order'` vs `'pay order'`; OM is lower-case, P2P Title Case). Compare literals against `events.activity` values, case-insensitively, and suggest the exact casing. |
| Redis stream + custom UI protocol | ❌ replaced by SSE (B5). |
| `create_insight` sub-graph, `switch_mode` | dropped (already decided) |

---

## Top blockers, in priority order

1. **B3 + B2: build the prepared dataset layer** (canonical DuckDB schema plus a sorted flattened Parquet). It fixes wrong SQL, wrong variant counts and the resource column in one build step, and every test depends on it.
2. **B1: re-scope "pm4py outputs auto-attach" to "canned analyses auto-attach"**, with SQL and pm4py engines.
3. **B4: case type per question family**, with money aggregated per owning object, then re-pin the eval numbers.
4. **B5: decide the transport and origin** (FastAPI + SSE AI-SDK parts + CloudFront `/api/*`) before the frontend mock is written.
5. **B6 + S1: own the MCP sessions and handles.**

**The single most important thing before coding:** accept (or replace) the **prepared dataset layer** of B3/B2. Every golden number, the SQL validator's test matrix, the pm4py contract tests and the Q6 guardrail rest on it. Without it, the first tests will lock in the 3,787-variant and $22.7M bugs.
