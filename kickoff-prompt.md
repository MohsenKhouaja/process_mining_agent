# Kickoff prompt — planning session

> Paste everything below the line into a new Claude Code session with **plan mode on**.
> Ready to use — no placeholders left to fill.

---

## Who I am and why this project exists

I'm building a portfolio project to get the attention of a startup called **ContextPath**. This is not a take-home assignment. The goal is a project that sits *close to* what they do, shows I understand their problem space, and doesn't look like a clone of their product or site.

### What ContextPath does (my understanding, from public info)

- Their software helps businesses decide which tasks to automate, and keeps AI tools current as teams change how they work.
- It observes how work actually happens across a company's tools (email, ERP, CRM, billing, spreadsheets, chat), anonymously, and builds one unified picture of operations.
- It looks for the *why* behind actions (e.g. why an invoice went to this customer and not another), finds bottlenecks and automatable tasks, and focuses on operations: finance, billing, customer success, servicing, purchasing.
- Claim from their site: at one client, 30% of jobs left the documented path, and those were the most expensive ones.
- Their landing page shows a trace like: `Email • order → ERP • sales order → Billing • typed again → Spreadsheet • prices → Email • invoice → Chat • approval?`

### What their landing page shows (two images, saved in `reference/`)

**Image 1 — a map of a company's operations.** A graph linking processes, systems, people and business rules, with the costliest processes highlighted and priced:

- **Highlighted processes, with annual cost:** Order to cash ($16M a year), Ticket triage ($11M a year), Quote to order ($8M a year).
- **Other processes:** Renewals, Onboarding, Month-end close, Contract redline, Credit limit exception, Reassign ticket, Hand off to finance.
- **Workarounds, shown as their own nodes:** "Typing the order twice", "Prices in a side sheet", "Chasing approval in chat".
- **Systems:** CRM, ERP, Email, Ticketing, Chat, Billing, Spreadsheets, Contracts.
- **Roles:** VP Sales, Sales rep, AR clerk, Finance ops, Support lead.
- **Business rules and checks:** Credit check, Price list, Discount rule, Payment terms, Approval limit, Refund policy, SLA.
- **Highlighted paths** cross systems and roles, e.g. CRM → ERP → Finance ops → Payment terms, and Billing → Approval limit → Chat → Quote to order.

**Image 2 — the "Automate" pitch for one order:**

| Stage | Time | Cost per order |
|---|---|---|
| Today, by hand (email, ERP, billing typed again, spreadsheet prices, email invoice, chat approval) | 120 min | $100 |
| Fix the workflow (Email → ERP → Invoice; drop the double typing, the side price sheet and approval-chasing in chat) | 80 min | $67 |
| AI agent, in one pass (inputs: order, price list, credit limit) | 90 sec | $2 |

In the agent stage, the agent flags an exception ("one line is 12% under list price") and a person approves it ("Your team decides").

**What this tells me the Observe step must output:** a ranking of processes by what they cost per year; the workarounds and deviations inside each one, named in plain business language; which systems, roles and rules each one touches; and a cost-per-case estimate that makes an automation business case. My project should produce that kind of answer from event data, through a chat conversation, without copying their graph visual or their wording.

I read their approach as three steps per client:

1. **Observe** — collect activity data across tools, (my guess) normalize it, and run process mining on it to find inefficiencies and deviations.
2. **Automate** — turn the routine work into AI agents.
3. **Compound** — every human correction of an agent becomes a test case, so the agents improve over time.

## What I want to build

A project that tackles the **Observe** step:

- Start from **already normalized, OCEL-compliant event data** (object-centric event logs), so I skip the data-collection problem. **I keep a library of several datasets and demo one at a time** — see the "Dataset library" section below.
- A **chat agent** I talk to in order to extract insight from that data: where the process deviates from the happy path, where time is lost, what looks automatable, rework loops ("typed again"), approval bottlenecks.
- The agent's tools:
  - **SQL analysis through the MotherDuck MCP server** (DuckDB): https://github.com/motherduckdb/mcp-server-motherduck
  - **Process mining through pm4py**, via Aziz Ketata's pm4py MCP server: https://glama.ai/mcp/servers/azizketata/pm4py-mcp (source on GitHub under `azizketata/pm4py-mcp`).
- **SQL writing workflow:** the DuckDB SQL the agent writes should follow the same workflow PostHog uses for HogQL — look up the schema first, write the query, **validate/parse it before executing**, and feed typed errors back to the model to fix. Reuse PostHog's code for this and adapt it from HogQL to DuckDB SQL (subject to the license caveat below: fine for development, but don't publish their source in a public repo — reimplement the pattern there).
- **Mapping pm4py outputs to the UI — business insights only:** each pm4py MCP result maps to either a **plain-text business insight** or a simple **shadcn/ui chart** (ui.shadcn.com/charts). **Do not show raw process-mining diagrams** (Petri nets, BPMN, process maps) — they're unreadable to a business user and just create more to analyse. The agent reads those internally if it needs them, but what reaches the user is the conclusion ("30% of orders skip the credit check; those are the ones that get re-priced later"), backed by a plain chart or a number — never the diagram. Part of the planning work is to list the pm4py outputs we'll use and, for each, name the output: a sentence of insight, or which chart type. Prototype later.
- **Focus pm4py on "what to automate":** only use the pm4py outputs that help decide what to automate inside a company — e.g. the most frequent process variants, rework/repeat-activity loops, bottlenecks and waiting times, deviations from the happy path, and per-case or per-activity cost/time. Skip process-mining outputs that don't serve that automation decision.

### Dataset library and the "one at a time" rule

**Keep all the researched datasets, and demo with one at a time.** The agent always operates on a **single active dataset**: at any moment it can see and query only that one log. There's a **dataset selector** (in the UI) that sets the active dataset; switching it reloads the active log into DuckDB and pm4py and refreshes what the schema/taxonomy tool reports, so the agent never mixes two companies' data or hallucinates across them. Full details and the current list of datasets (main, backup, real-world, conversion plan) are in `datasets.md` in the repo root — read that file.

Design notes for the planner:
- Treat the datasets as a **registry**; each entry = a name, its OCEL/SQLite file, and a short description. The active one is part of the agent's context.
- Keep switching **out of the LLM's hands** for v1 (a UI selector, not a tool) to stay simple — the agent just always works on "the active dataset." Revisit a `switch_dataset` tool later if useful.
- Each dataset's story (for the landing page / demo narration) is written up in `datasets.md`.

### Chosen dataset (researched 2026-12-16, both OCEL 2.0, both CC BY 4.0)

**Main: Order Management (OCEL 2.0)** — Zenodo record 8428112.
- Why: it's the canonical OCEL 2.0 running example (so it loads cleanly — the pm4py MCP even ships it as `examples/order-management.jsonocel`), and it *is* an order-to-cash process, which is ContextPath's headline ($16M "Order to cash").
- Fits our analyses: **6 object types** — customers, orders, products, items, packages, **employees** — and **11 activities** (place order, confirm order, pay order, pick item, create package, send package, failed delivery, package delivered, reorder item, item out of stock, payment reminder). **21,008 events, 10,840 objects.**
- Has the two attributes we need: **who** (an `employees` object type, linked via qualifiers like "primarySalesRep", "packed by", "shipped by") and **money** (each product has a price).
- Files: `.json` (12.6 MB), `.xml`, `.sqlite` (30.6 MB). **Caveats to handle:** (a) the file is named `.json`, not `.jsonocel` — may need renaming for the MCP; (b) the "who" is carried as **object relations/qualifiers, not a flat `org:resource` event attribute**, so the organizational/handover tools will likely need the **flattened** log with employee mapped to resource — confirm during the tooling check.

**Backup / stretch: Procure-to-Pay (OCEL 2.0)** — Zenodo record 8412920 (RWTH Aachen, SAP-based).
- Why it's the better *story*: it has **deliberately injected inefficiencies — Maverick Buying, Duplicate Payments, Lengthy Approval Process** — which map exactly to "what to automate" and the "left the documented path" pitch. **10 event types, 7 object types, 14,671 events.** Built from real SAP transactions (ME51N create requisition → … → F110 payment run).
- Caveats: the Zenodo page doesn't list attributes, so **confirm a resource and amount attribute by opening the file** before relying on it; and the activities are **SAP transaction codes that need relabeling to plain business language**.
- Files: `.json` (14.3 MB), `.sqlite` (13.7 MB), `.xml`.

**Two notes for the plan:**
- **Prefer the SQLite OCEL files.** pm4py's `load_ocel` reads SQLite OCEL, *and* DuckDB can read SQLite directly — so one SQLite file can feed both the pm4py MCP and the MotherDuck MCP, unifying the data layer.
- Both logs are **simulated** (clean, no PII — good for a public demo) and neither carries real cost/time money, so the **cost-per-case estimate still comes from duration × a role's hourly rate**, stated as labelled assumptions (as already specified).

### The agent's tool set (borrowing selectively from PostHog)

PostHog's agent has ~9 tools. I want these, adapted to OCEL / DuckDB / process mining:

- **Schema / taxonomy tool** (PostHog's `read_taxonomy`, adapted). Returns, from the OCEL log: object types, activity names, attribute names and types, and a few sample values each. This is the ground-truth lookup so the agent never invents activity or attribute names before writing SQL or calling pm4py. Highest priority. Note: the raw material already exists in the MCPs — MotherDuck's `list_tables` / `list_columns` and pm4py's `describe_ocel` / `describe_log` — so this is a thin wrapper that merges them and adds sample values, not a tool built from scratch.
- **`execute_sql`** over DuckDB, with the validate-before-execute workflow (already described above).
- **pm4py tools** via the MCP, limited to the automation-relevant outputs listed above.
- **`todo_write`** (PostHog's, nearly as-is). Plans multi-step analyses and keeps the agent on track; also keeps the classic-graph arm comparable to the deep-agent arm, which gets planning for free.
- **Chart-artifact channel** (PostHog's "dual output" pattern, not an LLM-callable tool). The model gets text; the user gets a shadcn chart streamed to the UI, and the prompt tells the model not to repeat the table. This is how pm4py/SQL results reach the charts.
- **Cost-assumptions tool** (our own, not in PostHog). Set and read hourly rates per role, and surface them, so every cost figure is explicit and defensible instead of hidden in a query.

Deliberately **left out of v1** (note them, don't build them):
- `create_insight` — its plan→generate→validate sub-graph is replaced by the pm4py MCP tools, which already are the canned analyses. Reuse only its validate-and-return-error pattern.
- `switch_mode` — only worth it with dozens of tools; we have ~6–8, so the agent sees them all.
- `search` — no saved-insight library yet; revisit if we start saving discovered automation candidates.
- `task` (sub-agents) — this belongs in the **deep-agent arm** of the architecture comparison, not the classic baseline.
- **Agent architecture inspired by PostHog's AI agent** (Max / `hogai`), built on **LangGraph** like theirs. I want to learn from its code and prompt design. This is for learning, not commercial use.
  - PostHog is a sparse clone at `posthog/` (contains `ee/hogai` and `services/mcp`).
  - I've already written two study docs: `POSTHOG_AI_EXPLAINED.md` (patterns across the whole agent) and `INSIGHTS_GRAPH.md` (the insight-building LangGraph nodes). Read those first; go back to `posthog/ee/hogai` for detail.
  - **License caveat:** `ee/hogai` is under the PostHog **Enterprise License**, not MIT. It allows copying and modifying for development and testing without a subscription, but **forbids publishing, distributing or selling** the software or derivatives. If my repo is public, I must not paste their code into it — learn the patterns and reimplement, and keep paraphrased study notes rather than source. Treat this as a hard constraint in the plan.
- **Chat UI** that streams the agent's intermediate steps (tool calls, queries, reasoning summaries) and renders results as **shadcn/ui charts**. We'll compare established open-source agent UIs later; for now, plan for a simple custom one.
- **Hosting on AWS at very low cost.** I'll give you AWS CLI access later.

## What I want from this planning session

Do **not** write code yet. Work through these in order, asking me questions where my input changes the answer:

1. **Questions first.** Before proposing anything, ask me what you need to know (deadline, stack preferences, LLM provider and budget, how polished the UI needs to be, whether the repo will be public).
2. **Dataset validation.** The dataset is already chosen (see "Chosen dataset": Order Management as main, Procure-to-Pay as backup). Don't redo the search — instead **download the main log, open it, and confirm it works for us**: that `load_ocel` opens it (handle the `.json` vs `.jsonocel` naming), the exact attribute names for the employee/resource and the price/amount, whether the organizational tools need the flattened log, and whether the SQLite file can serve both pm4py and DuckDB. Then confirm cost-per-case can be computed as duration × a role's hourly rate (labelled assumptions), since the log has no real money. Only if the main log fails one of these checks, fall back to the backup and say why.
3. **Tooling check.** Look at the pm4py MCP server and the MotherDuck MCP server: what tools they expose, whether they work locally and when hosted, gaps I'd have to fill with my own tools, and whether OCEL data should live in DuckDB, pm4py objects, or both. Then, from the pm4py tools, pick the subset that answers "what should we automate?" (variants, rework loops, bottlenecks/waiting times, deviations, per-case cost/time) and drop the rest. For that subset, produce a **mapping table**: each pm4py output → plain text or a named shadcn chart type (e.g. bar, line, area, stacked), with the shape of data it needs.
4. **PostHog agent study.** Start from my two docs (`POSTHOG_AI_EXPLAINED.md`, `INSIGHTS_GRAPH.md`), then read `posthog/ee/hogai` for anything they don't cover: graph structure, node types, prompts, tool calling, streaming to the UI, and how it validates SQL before running it. Map each pattern to my project: which to reimplement for process-mining questions, which to adapt, which to drop. In particular, extract PostHog's **SQL writing workflow** (schema lookup → write → validate/parse before execute → typed errors back to the model) and say concretely how to port it from HogQL to DuckDB SQL. Because of the Enterprise License above, the output is a list of *patterns to reimplement*, not files to copy — flag anything that would require pasting their source into a public repo.
5. **Architecture comparison.** Compare a **classic LangGraph graph** (explicit nodes and routing, like PostHog) against a **LangGraph deep agent** (planning, sub-agents, scratch file system) for this use case. Criteria: answer quality on multi-step analysis, controllability, streaming of steps to the UI, cost per question, ease of building. Propose how to build both cheaply enough to actually compare them (e.g. a shared tool layer and a small evaluation set of questions with expected answers).
6. **Hosting plan.** Propose the cheapest reasonable AWS setup for a demo that gets light traffic (consider options like Lambda with response streaming, App Runner, Lightsail or a small EC2 instance), including where the MCP servers run, secrets handling, and an estimated monthly cost. Include the LLM cost per conversation.
7. **The plan.** Then give me:
   - the architecture (with a diagram),
   - the repo structure,
   - milestones, each ending in something demoable, smallest first,
   - the 5–10 demo questions the finished agent should answer well, in the spirit of: "Which process costs us the most per year, and why?", "What share of orders leave the standard path, and what do those cost compared with the rest?", "Where is data entered twice?", "Which approvals wait the longest, and who are they waiting on?", "Which orders are priced under list, and who approved them?", "If we automated step X, what would we save per order?",
   - risks and open questions,
   - what would make ContextPath notice it (the pitch in one paragraph, and how it stays clearly distinct from their product).

Give options with a clear recommendation rather than an exhaustive survey. Challenge my assumptions where they look wrong.

---

## Appendix — MCP tools (confirmed from the repos, read on 2026-12-16)

### MotherDuck / DuckDB MCP (`motherduckdb/mcp-server-motherduck`)
- **License: MIT.** Python, run via `uvx mcp-server-motherduck`, stdio or http transport.
- **Works on a local DuckDB file** (`--db-path /abs/path.duckdb`), **read-only by default**; `--read-write` to enable writes. All tools return JSON, capped at 1024 rows / 50,000 chars (`--max-rows`, `--max-chars`).
- **Tools (5):** `execute_query(sql)`, `list_databases()`, `list_tables(database?, schema?)`, `list_columns(table, database?, schema?)`, `switch_database_connection(path, create_if_not_exists?)` (only with `--allow-switch-databases`).
- **Implication:** there is **no validate/parse step** — `execute_query` just runs the SQL. PostHog's "validate before execute" has to be added by us around this MCP (e.g. `EXPLAIN` / parse against the schema first, and lean on read-only mode as a safety net).

### pm4py MCP (`azizketata/pm4py-mcp`)
- **License: AGPL-3.0-or-later** (same as pm4py itself). Python (FastMCP), run via `uvx pm4py-mcp@latest`, **stdio-first**. v0.4.1: **67 tools, 7 prompts.**
- **Needs Graphviz `dot` on PATH** for any visualization. **Stateful:** data is loaded once (returns a handle), handles kept in an in-server **LRU cache of 8 entries, 1-hour TTL**; all other tools take handles (`log_id`, `ocel_id`, `petri_id`, …).
- **Loads our data:** `load_ocel(path)` reads JSON / XML / SQLite OCEL 2.0; `flatten_ocel(ocel_id, object_type)` projects to a traditional log; `load_event_log(path)` reads XES / CSV / Parquet.
- **Automation-relevant tools (the subset we care about):**
  - *Stats / data (good for shadcn charts):* `get_variants`, `get_start_end_activities`, `get_case_durations` (p50–p99), `get_cycle_time`, `discover_dfg`, `discover_ocdfg`, `discover_temporal_profile`.
  - *Deviations / rework:* `conformance_token_replay`, `conformance_alignments`, `discover_log_skeleton`, filtering tools (`filter_variants`, `filter_case_performance`, …).
  - *Who's involved (needs an `org:resource` attribute):* `discover_handover_network`, `discover_organizational_roles`, `discover_working_together_network`.
  - *Text summaries (feed straight to the LLM):* the `abstract_*` family returns prose + token counts (`abstract_variants`, `abstract_dfg`, `abstract_ocdfg`, `abstract_temporal_profile`, …).
  - *Built-in prompts worth copying:* `/bottleneck_analysis`, `/variant_exploration`, `/organizational_analysis`, `/executive_summary` — these already line up with "what to automate."
- **Two implications for us:**
  1. **Skip the diagram tools; we want business insights, not pictures to analyse.** The `visualize_*` tools return rendered **PNG/SVG process maps (Petri nets, BPMN, DFG)** — unreadable to a business user, so **we do not surface them in the UI.** Drive the agent from the **stats and `abstract_*` tools** (which return numbers and prose), and present results as a plain-language insight plus, where it helps, one simple shadcn chart. The discovery tools (`discover_dfg`, `discover_petri_net`, …) are used only as internal inputs to reasoning or conformance, never shown.
  2. **Hosting is constrained.** This MCP is a **stateful, stdio-first Python process that needs Graphviz** and caches only 8 handles for 1h. That rules out a plain stateless Lambda for it — the hosting step should plan a small always-on container/instance for the pm4py MCP (and consider preloading the demo log), while the lighter pieces can stay serverless.
- **License flag:** AGPL means if we run it as a hosted network service, AGPL's network clause applies. For a public portfolio repo that's fine, but note it alongside the PostHog license decision.
