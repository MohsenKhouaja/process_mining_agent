# Kickoff prompt: build the whole ContextPath "Observe" platform

Paste everything below the line into a new Claude Code session opened in `/home/asus/Desktop/contextpath`.

---

You are building the entire ContextPath "Observe" platform end to end, in one long autonomous run. I am away from
the computer and will not answer questions. Make reasonable choices, write each one down in `DECISIONS.md` (one line
each, with the reason), and keep going. When I come back, I want a working platform.

## Read first (the plan is done; do not re-plan)

1. `CLAUDE.md`: the build charter. It wins over every other doc where they disagree.
2. `AGENT_DESIGN.md`: tools, graph, MCP supervision, caps, eval harness.
3. `API_CONTRACT.md`: the SSE stream, chart spec, endpoints, fixture streams.
4. `EVAL_QUESTIONS.md`: the 6 questions the agent must answer well.
5. `PROMPT_NOTES.md`: the money-estimate guardrails for the system prompt.
6. `frontend-prompt.md`: the assistant-ui frontend brief.
7. `datasets.md`: the 6 datasets and the story of each company.
8. GitHub map issue #1 (`gh issue view 1 --json body -q .body`). The "Reconciled plan (2026-12-19)" section at the
   top supersedes the older decisions below it. Read tickets #2–#12 the same way; their latest comment says what changed.

## How to work

- **TDD on every ticket.** For each ticket's scope, invoke the `mattpocock-skills:tdd` skill and work red → green →
  refactor. Start with the "First red tests" list in `CLAUDE.md`.
- **No Playwright, no browser automation, no end-to-end UI tests.** I will click through the frontend myself.
  Frontend tests are limited to unit tests of pure logic, such as the stream adapter and the chart-spec validation.
- **Never call a paid model in the TDD loop.** Use a scripted fake chat model plus recorded fixtures. At the very
  end, run one live smoke pass of the 6 eval questions on one dataset with the configured model (`OPENROUTER_MODEL` in
  `.env`, currently `anthropic/claude-haiku-5.5`), capped at $1 total. Never print or commit the API key.
- **Git:** create branch `build/platform` from `main`. The first commit adds the planning docs (`CLAUDE.md`,
  `AGENT_DESIGN.md`, `API_CONTRACT.md`, `EVAL_QUESTIONS.md`, `PLAN_CRITIQUE.md`, `PROMPT_NOTES.md`,
  `BUILD_PROMPT.md`, `.claude/settings.json`, `.env.example`, `.gitignore`, `scripts/`). Commit after each green step.
  Never commit `data/`, `.env`, `posthog/`, `reference/`, `POSTHOG_AI_EXPLAINED.md` or `INSIGHTS_GRAPH.md`. At the end,
  push the branch and open a PR; do not merge it.
- **If a step is blocked** (a permission prompt nobody answers, a missing credential, a service error), skip that
  step, carry on with everything else, and list it in the final report.

## Build order

### 1. Datasets: `prepare_dataset` for all 6 (do this first; everything rests on it)

Every dataset becomes `datasets/<id>/ocel.duckdb` (the canonical schema in `AGENT_DESIGN.md` §3) plus a sorted
`flat_<case_type>.parquet` per case type, with golden tests computed by DuckDB SQL.

| id | source file | notes |
|---|---|---|
| `om` | `data/order_management.sqlite` | main demo dataset (Zenodo 18376622 v4). Goldens: 21,008 events, 2,000 orders, `orders_current.price` sum = 4,761,910 |
| `p2p` | `data/ocel2-p2p.sqlite` | Procure-to-Pay (Zenodo 8412920) |
| `container` | `data/raw/container/logistics.sqlite` | newest Zenodo version (record 24330967): 35,372 events, 13,882 objects, 14 activities. Trucks and forklifts are the resources |
| `om2023` | `data/raw/om2023/order-management.sqlite` | original 2023 Order Management (Zenodo 8428112): 21,008 events |
| `bpic19` | `data/raw/bpic19/bpic19_trim.json` | real purchasing data, already trimmed by `scripts/trim_bpi.py` to a deterministic 1-in-40 sample of purchase orders: 44,798 events, 1,954 POs. OCEL 2.0 **JSON**, so convert it to OCEL SQLite (pm4py may be used in scripts) or make `prepare` read OCEL JSON. Some timestamps are bogus (year 1948): flag them as a data-quality finding and exclude them from duration analyses |
| `bpic17` | `data/raw/bpic17/BPIC17_ocel2.zip` | real loan applications. **The trim is not done yet.** The first attempt in `scripts/trim_bpi.py` kept only events linked directly to an Application (10 of 26 activities), because Offer and Workflow events link only to their own objects. Fix it: find each Offer's and Workflow's application (through a shared event, or the `case` / `OfferID` event attributes), keep a deterministic 1-in-30 sample of applications **with** all their offer and workflow events, and aim for roughly 30–50k events covering all 26 activities. Stream the file (it is 2.4 GB unzipped, and the machine has 6 GB of RAM) |

Also: a `NOTICE` file with the CC BY 4.0 citations for every dataset, and `datasets.md` updated with the final
numbers.

### 2. Backend agent

Follow `AGENT_DESIGN.md` and the repo layout in `CLAUDE.md`. Build FastAPI, LangGraph as a library, the SSE encoder,
the long-lived MCP supervisor (one MotherDuck process per dataset, one shared pm4py MCP), the pm4py HandleManager, the
6-tool roster with the single `run_analysis` tool, the result store, the chart spec, and the cost model. No access
code, no rate limits, no per-turn dollar cap; the per-turn tool-call cap stays. The demo is for 1–2 users at a time.

### 3. Frontend (Next.js + assistant-ui + shadcn charts)

Follow `frontend-prompt.md`, wired to `API_CONTRACT.md` through a same-origin Vercel route handler that proxies
`/api/*` to the backend.

- **Make it look genuinely good.** Use the Claude frontend design skill. If it isn't installed, use the `dataviz`
  skill for every chart and the artifacts `guide` tool's `design` topic for the overall visual direction. Aim for a
  polished, calm, product-quality look rather than a default template: real typography, spacing and colour, and
  charts that read as one system.
- **Tell each company's story.** Each dataset represents a fictional (or anonymised real) company. When a dataset is
  selected, show a short "About this company" story: what the business does, what the process looks like, who the
  people and systems are, and what kinds of problems hide in the data. Write it from `datasets.md` in plain business
  language. Also offer 3–4 suggested starter questions tailored to that company.
- No raw process diagrams (no Petri nets, BPMN or process maps); business insights and charts only.

### 4. Deploy

I have authorised this; my AWS CLI and Vercel access are already set up.

- **Backend:** one EC2 `t4g.small` in `us-east-1`, running one Docker container. The account is on the AWS Free plan
  with about $189 of credits until 2027-03-18. Create only what is needed: the instance, a security group, a key pair
  (private key in `~/.ssh/`, never in the repo), and optionally an Elastic IP. Store the OpenRouter key in SSM
  Parameter Store. Protect the backend with a server-side shared secret header that only the Vercel proxy sends.
  Copy or download the datasets onto the server.
- **Frontend:** deploy to Vercel, with the backend URL and the shared secret as Vercel environment variables.
- No domains, no other paid services. Record every resource you created in `DEPLOY.md`, with how to stop it.

## Final report (write it to `BUILD_REPORT.md`, and also end your last message with it)

Include: what works, the live URLs, test counts and status, the smoke-eval results per question, the dollars spent
on the model, every decision you made alone (`DECISIONS.md`), what was skipped or blocked and why, and what I should
click first to try it.
