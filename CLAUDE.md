# ContextPath "Observe" — build charter

A chat assistant that reads a company's object-centric event log (OCEL 2.0) and answers business
"what should we automate / where is the money leaking" questions. It is backed by a **DuckDB SQL
tool** and a **pm4py process-mining tool**, with an **assistant-ui** frontend (Next.js + shadcn
charts) on **Vercel** and a **FastAPI** backend on **AWS EC2**. Portfolio piece aimed at the startup
ContextPath. The repo is **private** (since 2026-12-18), but the **live demo is public**, see the
relaxed licensing section below. Default model: **Claude Haiku 5.5** via OpenRouter (user's choice,
2026-12-19).

**Status:** planning done + adversarially critiqued. This file is the *reconciled* plan — it supersedes
the pre-critique wording where they disagree. Full detail lives in `PLAN_CRITIQUE.md`,
`AGENT_DESIGN.md`, `API_CONTRACT.md`. The decisions index is GitHub issue #1.

---

## Licensing — relaxed (decided 2026-12-19)

The user asked to stop spending effort on licensing hygiene and just build. What remains:

1. **PostHog `posthog/` code:** read it freely for ideas and structure; write our own version rather than
   pasting files or functions verbatim (its Enterprise license forbids production use, and the demo is
   production). This costs nothing extra: the patterns are what we need, not their code.
2. **pm4py:** the served backend talks to it through the pm4py MCP (already the design, and it's what we
   want anyway). Scripts, notebooks and tests may `import pm4py` directly if it's handy.
3. No CI licensing greps, no fingerprint checks. Keep `posthog/` and `reference/` gitignored as they are.

---

## Corrected architecture (reconciled with the critique)

- **Data layer FIRST (B3 + B2).** A build-time `prepare_dataset` step (our MIT Python, DuckDB only)
  turns each raw OCEL SQLite into a clean `datasets/<id>/ocel.duckdb` — a small **canonical schema
  identical across datasets** — plus a **sorted, flattened Parquet log per case type**. The model only
  ever queries the clean file, never raw OCEL. This fixes the $22.7M-vs-$4.76M trap and the
  3,787-vs-286 variant bug in one step. **Everything else depends on it.**
- **Charts = canned analyses, not raw pm4py (B1).** ~10 of the 15 chart shapes are deterministic
  **DuckDB SQL** (our code). pm4py MCP only does: variants (on the sorted log), duration percentiles,
  optional conformance fitness, temporal profile, and `abstract_*` prose. Expose **one**
  `run_analysis(analysis, object_type)` tool so the roster stays ~6 tools.
- **Case type per question (B4).** money / reminders / receivables → `orders`; fulfilment, rework,
  end-to-end variants → `items`; delivery failures → `packages`. **Money is always summed over distinct
  owning objects** (per order). Re-pin the eval numbers from our own SQL.
- **Transport (B5) — chosen:** FastAPI + **LangGraph as a library** + **SSE** (AI-SDK UI-message-stream
  parts). The **Vercel frontend calls a same-origin Vercel route handler that proxies to the EC2
  backend** server-side — no mixed content, no CORS. No LangGraph Server.
- **Own the MCP sessions (B6 + S1).** Long-lived stdio sessions in the FastAPI lifespan; a
  `HandleManager` transparently re-loads a pm4py log when its handle expires (the pm4py cache TTL is 1h
  from insertion, not access). The model never sees raw MCP tools — our wrapper tools call the sessions.
- **SQL validate-before-execute (S4).** sqlglot is **advisory/structural only** (single statement,
  SELECT/WITH only, extract identifiers for warnings, inject LIMIT). DuckDB **`EXPLAIN` on a read-only
  connection is the real check**. Drop the separate catalog-diff. Test against the MCP's pinned DuckDB
  version. Retry has no fixed per-query cap but a hard per-turn **tool-call** cap (stops loops).
- **MotherDuck MCP (S5).** One process **per dataset**; `--query-timeout 20`; always pass the db file
  path; parse its error JSON into typed errors; compute N for "top 20 of N" with a count query.
- **Model choice is the user's.** The model is one env var (`OPENROUTER_MODEL`) + a price-table row; never
  hard-code a model name in code or tests. Prices are read from the profile, not assumed.
- **Demo scale.** At most 1–2 concurrent users: one uvicorn worker, no extra concurrency machinery.
- **Budget (S3).** Real cost ≈ **$0.10/question** on GLM-4.6-class pricing → plan $10 as ~**$3 dev / $4 eval / $3 demo**.
  Pin the OpenRouter provider and log usage. The only spending cap is the user's OpenRouter per-key
  limit. **Never call a live/paid model in the TDD loop** — use a scripted fake chat model + recorded
  cassettes; live evals are a manual `make eval`.
- **No access control (S10, decided 2026-12-19).** No access code, no rate limits, no per-turn dollar
  cap, no kill switch: the URL is shared only with people the user chooses, and the OpenRouter key cap
  bounds spend. When that cap is hit, show "demo out of credit" (`budget_exhausted`).
- **Dataset binding (S7).** A thread is bound to one dataset at creation; changing the selector starts a
  new thread (keeps dataset-switching out of the model's hands and out of its context).

---

## Build order

1. **`prepare_dataset` (the tidy-up step) + its golden tests.** Do this first — everything rests on it.
2. **Backend agent** — tools, graph loop, MCP supervisor, SSE — TDD against a fake model.
3. **Frontend** (assistant-ui) against the shared fixture streams in `API_CONTRACT.md` — can run in
   parallel once the contract is frozen.
4. **Deploy** — Vercel (frontend) + EC2 (backend). AWS work is last.

TDD throughout (red → green → refactor).

---

## Repo layout (target)

```
backend/
  pyproject.toml            # langgraph, langchain-openai, fastapi, sse-starlette, sqlglot, duckdb, mcp, pydantic
  src/observe/
    config.py               # env + dataset registry + price table
    llm.py                  # provider seam
    datasets/prepare.py     # build step: OCEL sqlite -> ocel.duckdb + flat_<type>.parquet  (B2/B3)
    mcp/supervisor.py       # long-lived stdio sessions, restart, locks (B6)
    mcp/handles.py          # pm4py HandleManager (S1)
    sql/validate.py  sql/format.py  sql/warnings.py  sql/errors.py
    analyses/catalog.py     # canned analyses: SQL + pm4py engines (B1)
    results/store.py        # resultId store (sqlite)
    charts/spec.py          # pydantic spec + caps/overflow (API_CONTRACT)
    cost/model.py
    graph/state.py graph/nodes.py graph/build.py
    api/app.py api/stream.py   # FastAPI + SSE encoder
  tests/  unit/ contract/ (real MCP subprocess, slow) golden/ (real data) replay/ (cassettes)
frontend/                   # per frontend-prompt.md, adapter -> API_CONTRACT (+ /api proxy route to EC2)
contracts/                  # JSON Schemas + fixture streams shared by both sides
evals/                      # rubric YAML + runner
```

## First red tests (in order)

prepare-step row counts (21,008 events; 2,000 orders) → `orders_current.price` sum = 4,761,910 →
deterministic flattened variant count (whatever our SQL gives) → MCP contract: `load_event_log(parquet)`
+ `get_variants` matches it → `validate()` 30-query dialect matrix → MotherDuck error JSON parsed into a
typed error → result formatter caps + `(null)` → chart spec validates against result columns → graph
loop with a fake model (tool call → tool result → final text) → hard tool-call cap unbinds tools and
forces an answer.

---

## Conventions

- Refer to GitHub tickets by name, not number.
- Reuse MCP built-ins before reimplementing.
- **No raw process diagrams** in the UI (no Petri nets / BPMN / process maps) — business insights only.
- Keep all datasets; demo one at a time.
- Eval checking is tiered: deterministic trace/number checks (mechanical, incl. the Q6 money upper-bound
  guard) → pinned LLM-judge criteria (only in `make eval`) → human spot-check for the demo.
