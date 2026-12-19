# Build report: ContextPath "Observe"

Built autonomously on branch `build/platform` (2026-12-19). Not merged.

## What works

- **Data layer.** `prepare_dataset` turns all 6 OCEL logs into a canonical `ocel.duckdb`, sorted flat Parquet logs per case type and a taxonomy file. Goldens pin the numbers (Order Management: 21,008 events, 2,000 orders, total order value 4,761,910, 255 variants, 84.5% of items off the top path; P2P: 1,598 POs, 40 variants, 80.5% deviating). The BPI logs are sampled (1-in-40 purchase orders, 1-in-30 loan applications).
- **Backend.** FastAPI + LangGraph (library) + SSE in the AI-SDK UI-message-stream shape. Six tools (`get_schema`, `run_sql`, `run_analysis`, `render_chart`, `cost_model`, `todo_write`), MotherDuck MCP per dataset (lazy start), one pm4py MCP with a handle manager that reloads expired logs, SQL validated by sqlglot (structure) + DuckDB `EXPLAIN` (truth), typed SQL errors, result store, presentation-only chart specs with caps and overflow, cost model that keeps labor and cash apart, per-turn tool-call cap. No access code or rate limits, as decided.
- **Frontend.** Next.js + assistant-ui + shadcn/recharts. Dataset selector (switching starts a new conversation), per-dataset "About this company" story with facts and four starter questions, streamed steps (SQL collapsed, analyses and charts drawn inline), pinned plan, empty/invalid/error/skeleton states, "view as table", "show all rows", light and dark themes, same-origin `/api/*` proxy that adds the shared secret. No process diagrams.
- **Deploy.** Backend on EC2, frontend on Vercel, both live.

## Live URLs

- App: **https://contextpath-observe.vercel.app** (public)
- Backend: `http://100.61.205.86:8000` (needs the `x-observe-secret` header; only the Vercel proxy has it)
- Resources and how to stop or delete them: [DEPLOY.md](DEPLOY.md)

## Tests

| Suite | Result |
|---|---|
| Backend (`pytest`, includes the slow real-MCP contract tests) | **197 passed** |
| Frontend (`vitest`: SSE parser, wire reducer vs shared fixtures, Zod contract, block resolution, formatting) | **31 passed** |
| Frontend typecheck, ESLint, production build | clean |
| Docker image | built and run locally (x86) and on the instance (arm64) |

No Playwright or browser automation was used (build rules).

## Live smoke eval (Order Management, 6 questions, deployed backend)

Model `anthropic/claude-haiku-5.5` via OpenRouter. Mechanical checks only (tool trace, regexes, Q6 money upper bound of 4,761,910). Raw answers: [evals/results/smoke_om_2026-12-19.json](evals/results/smoke_om_2026-12-19.json).

| Question | Result | Cost |
|---|---|---|
| Q1 best automation opportunity | PASS (stock-out to reorder step, 1,544 items) | $0.0053 |
| Q2 share leaving the standard path | PASS (84.5% of items; 22.1% of orders needed a reminder) | $0.0033 |
| Q3 longest waits | PASS (delivered to first reminder about 14 days, n = 1,606) | $0.0009 |
| Q4 repeated work | PASS (failed deliveries, repeat reminders) | $0.0006 |
| Q5 who carries the load | PASS (reports coverage, balanced load, top handovers) | $0.0007 |
| Q6 money | PASS (443 of 2,000 orders, 1.03M of 4.76M; no inflated figure) | $0.0031 |

One extra P2P question through the public Vercel URL confirmed SSE streaming end to end (first byte 0.3 s, 349 events, $0.0035).

**Model spend: about $0.02 in total** (cap was $1). The checks are mechanical, so "PASS" means the shape and key facts are right, not that a human judged the prose. Spot-read the answers before demoing.

## Decisions made alone

All in [DECISIONS.md](DECISIONS.md), one line each. The ones most worth a look: DuckDB pinned to 1.5.6 to match the MotherDuck MCP; BPI logs sampled; assistant-ui driven by our own wire reducer; Vercel deployment protection turned off for a public URL; plain HTTP between Vercel and EC2.

## Skipped, blocked or weak

- **UI not looked at.** No browser automation was allowed, so the layout, chart rendering and hydration were never seen by me. Typecheck, lint, build, SSR and proxy curls pass. Expect some visual polish work; open it first.
- **No TLS on the backend.** The shared secret crosses the internet in clear text between Vercel and EC2. Add Caddy and a domain before wide sharing.
- **Memory is tight.** The instance has 2 GB; MotherDuck servers start lazily (~130 MB each) and pm4py takes ~270 MB; a 2 GB swapfile is on. Heavy use of several datasets at once may swap.
- **LLM judge not built.** Evals are the mechanical tier only (`make eval`); the pinned judge criteria and human spot-check are still to do.
- **Only Order Management was smoke-tested** against the live model, plus one P2P question. The container "cross-domain" run and the BPI datasets were not exercised with the model.
- `cost_model` has no `filter_sql` option; Q1 on Order Management picked stock-outs rather than the expected dunning story (the answer is grounded in the data, but differs from `EVAL_QUESTIONS.md`).
- The OpenRouter per-key cap is the only spending limit, as decided.

## What to click first

1. Open https://contextpath-observe.vercel.app and read the Order Management story.
2. Click a starter question, e.g. "Where do orders wait the longest, and what would it cost us?", and watch the steps stream.
3. Switch the dataset to Procure-to-Pay and ask about duplicate payments.
4. Toggle dark mode, and try "View as table" on a chart.
5. When done, cap or revoke the OpenRouter key and stop the instance (see DEPLOY.md).
