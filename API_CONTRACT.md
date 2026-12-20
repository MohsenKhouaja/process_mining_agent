# API contract: agent ↔ frontend wire format

This is the contract the Python backend and the assistant-ui frontend build against independently. It implements ticket #9 (presentation-only chart spec, data by `resultId`, top-N cap with overflow, explicit empty state, `table` fallback, skeleton/error states) and the critique's fixes to it ([`PLAN_CRITIQUE.md`](PLAN_CRITIQUE.md) B5, S6, S7, S10). Backend internals are in [`AGENT_DESIGN.md`](AGENT_DESIGN.md).

**Source of truth:** JSON Schemas in `contracts/schemas/*.json`, generated from the backend's pydantic models. The frontend's Zod schemas are generated from or tested against the same files. Fixture streams in `contracts/fixtures/*.jsonl` are replayed by both sides' tests.

**Contract version:** `observe-wire/1`, sent as header `x-observe-wire: 1` on every response.

> **[D] Transport decision (critique B5).** This contract uses an SSE stream of **AI SDK UI-message-stream parts**, served by FastAPI, rather than the LangGraph Server API. Our payloads (§4–§6) are transport-independent. If the team keeps assistant-ui's LangGraph runtime and a LangGraph Server, §9 gives the mapping. Verify the part names against the current AI SDK docs before freezing; they're listed in §3.

---

## 1. Endpoints

Every endpoint is same-origin under `/api` (a Vercel route handler proxies `/api/*` to EC2 server-side), so there's no CORS. No auth header and no rate limits (decided 2026-12-19: the URL is shared privately and the OpenRouter key cap bounds spend).

| method & path | purpose | response |
|---|---|---|
| `GET /api/datasets` | dataset registry for the selector | `200 DatasetList` |
| `POST /api/threads` | create a thread bound to a dataset | `201 Thread` |
| `GET /api/threads/{threadId}` | thread metadata + message history (reload); `running: true` while a turn is in progress | `200 ThreadWithMessages` |
| `POST /api/chat` | send one user message, stream the turn (`retry: true` re-asks the last question in place of the failed answer) | `200 text/event-stream` (§3) |
| `GET /api/threads/{threadId}/stream?from=n&turn=id` | reattach to the thread's turn: replay events from index `n`, then follow it live (§3.3) | `200 text/event-stream`, `204` if no turn or `turn` is not the current one |
| `POST /api/threads/{threadId}/cancel` | Stop button: cancel the running turn (closing the connection does not); replies once it has stopped | `200 {"cancelled": bool}` |
| `POST /api/threads/{threadId}/cost` | cost card what-if: recompute an estimate with the user's assumptions, no model call (§5.5) | `200 CostOutput`, `409` while a turn runs |
| `GET /api/results/{resultId}?threadId=…&offset=0&limit=200` | rows behind a resultId (re-render, "show all rows" in a table) | `200 ResultPage` |
| `GET /api/healthz` | liveness + MCP health | `200 {"ok":true,"mcp":{"pm4py":"up",…}}` |

### 1.1 Dataset selector

```jsonc
// GET /api/datasets → DatasetList
{ "datasets": [
  { "id": "om",  "title": "Order Management (simulated order-to-cash)",
    "description": "Simulated products company: order, bill, pick, pack, ship.",
    "attribution": "Knopp & van der Aalst, RWTH Aachen — Zenodo 18376622 — CC BY 4.0",
    "defaultUnitLabel": "per item (one order = several items)" },
  { "id": "p2p", "title": "Procure-to-Pay (simulated SAP purchasing)", "...": "..." }
], "defaultId": "om" }
```

```jsonc
// POST /api/threads  body:
{ "datasetId": "om" }
// → 201 Thread
{ "threadId": "th_8c1e…", "datasetId": "om", "createdAt": "2026-12-18T09:00:00Z" }
```

**Rule (critique S7):** a thread's dataset never changes. When the user picks another dataset, the UI creates a new thread and shows "New conversation on Procure-to-Pay". The header always shows the thread's dataset. `POST /api/chat` with a `datasetId` that doesn't match the thread → `409 {"error":{"code":"dataset_mismatch"}}`.

---

## 2. Chat request

```jsonc
// POST /api/chat
{ "threadId": "th_8c1e…",
  "datasetId": "om",                       // must match the thread (defensive)
  "message": { "id": "msg_u_01", "text": "Where do cases wait the longest?" } }
```

- The client sends **only the new user message**. The server holds the history in the LangGraph checkpointer. With assistant-ui's AI SDK runtime, use the transport's request hook to send `{threadId, datasetId, message}` instead of the full message array.
- **Cancel** = close the connection (`AbortController`). The server stops the graph at the next node boundary and keeps the partial state.
- **One turn at a time per thread.** A second concurrent request → `409 {"error":{"code":"turn_in_progress"}}`.

---

## 3. Stream events (SSE)

Response headers: `content-type: text/event-stream`, `cache-control: no-cache`, `x-vercel-ai-ui-message-stream: v1`, `x-observe-wire: 1`. Every event is one `data: <json>\n\n` line. The stream ends with `data: [DONE]\n\n`. A keep-alive comment `: ka\n\n` goes out every 10 s, so CloudFront and proxies don't cut idle streams.

### 3.1 Event types, in order of appearance

| `type` | payload | when |
|---|---|---|
| `start` | `{messageId}` | first event of the assistant turn |
| `start-step` / `finish-step` | `{}` | around each LLM call (one ROOT iteration) |
| `reasoning-start` / `reasoning-delta` / `reasoning-end` | `{id}` / `{id, delta}` / `{id}` | optional; only if the model provider exposes reasoning text (may never appear) |
| `text-start` / `text-delta` / `text-end` | `{id}` / `{id, delta}` / `{id}` | the assistant's prose, streamed |
| `tool-input-start` | `{toolCallId, toolName}` | the model began a tool call → **render the tool skeleton** |
| `tool-input-delta` | `{toolCallId, inputTextDelta}` | streamed argument JSON (optional; the UI may ignore it) |
| `tool-input-available` | `{toolCallId, toolName, input}` | the args are complete and valid JSON (§5) |
| `data-status` | `{data: Status}`, `transient: true` | progress inside a tool (§3.2) |
| `tool-output-available` | `{toolCallId, output}` | the tool finished; `output` is the UI artifact (§5). **Render the chart/table/step here** |
| `tool-output-error` | `{toolCallId, errorText}` | the tool **crashed** (a bug, not a SQL error) → error card |
| `data-todos` | `{id:"todos", data:{todos:Todo[]}}` | after each `todo_write`. The same `id` means the UI replaces the previous version |
| `data-usage` | `{data: Usage}` | once, just before `finish` |
| `error` | `{errorText, code?}` | turn-level failure (provider down, budget exhausted, recursion) |
| `finish` | `{}` | last event before `[DONE]` |

Tool names: `get_schema`, `run_sql`, `run_analysis`, `render_chart`, `cost_model`, `todo_write`. **Not** `execute_sql`; `frontend-prompt.md` is stale on this.

### 3.3 Turns outlive their request (time slices and reattach)

A turn runs on the backend as its own task; HTTP responses only follow it. Each response ends after
`OBSERVE_STREAM_SLICE_S` (default 250 s, under the Vercel proxy's 300 s limit) with
`{"type":"data-continue","data":{"from":n,"turn":id},"transient":true}` and no `[DONE]`; `n` counts the events sent so far
(`data-continue` itself is not counted). The client reattaches with `GET /api/threads/{id}/stream?from=n&turn=id`. Every
stream response also carries the turn id in an `x-observe-turn` header; a reattach naming a turn that a newer one has
replaced gets `204`. A cost edit (`POST /cost`) and the start of a turn hold the same per-thread lock, so a question sent
during an edit waits for it. A dropped
connection is handled the same way, from the number of events the client has applied. The agent has no time limit;
only `[DONE]` (after `finish`) ends a turn. Closing the connection never cancels a turn: Stop calls
`POST /api/threads/{id}/cancel`, which ends the stream with `finish` and keeps the partial answer.

### 3.2 Shared payload types

```ts
type Status = {
  toolCallId: string;
  phase: "validating_sql" | "explaining_sql" | "running_sql" | "loading_log" | "running_analysis" | "computing_cost";
  message: string;            // ≤ 80 chars, e.g. "Checking the query against the schema…"
};
type Todo = { id: string; content: string; status: "pending" | "in_progress" | "completed" };
type Usage = {
  llmCalls: number; toolCalls: number; inputTokens: number; outputTokens: number;
  costUsd: number;            // this turn
  limitHit: null | "tool_calls" | "run_sql" | "cost";   // UI may show "answer limited by budget"
  model: string;
};
```

Turn-level `error.code` values: `provider_unavailable`, `budget_exhausted` (OpenRouter key out of credit), `internal`.

---

## 4. The chart/table block (#9 spec, completed)

Every visual in the UI is a **ChartBlock**: `spec` (presentation, validated both sides) plus `data` (rows the backend attached) plus `overflow` and `status`. Blocks arrive inside tool outputs (§5). The model authors a spec only via `render_chart`; `run_analysis` blocks are built by the backend with the #6-fixed type.

### 4.1 `ChartSpec` (presentation only, no rows, no colours)

```ts
type ChartType = "stat" | "bar" | "hbar" | "grouped-bar" | "stacked-bar" | "area" | "line" | "histogram" | "table";

type ChartSpec = {
  type: ChartType;
  title: string;                         // ≤ 80 chars
  resultId: string;                      // "r_" + 10 hex
  caption?: string;                      // ≤ 200 chars; factual footnote: unit, support n, metric definition
  // charts (bar, hbar, grouped-bar, stacked-bar, area, line, histogram):
  xKey?: string;                         // category / time / bucket column
  series?: { key: string; label: string; format?: NumberFormat }[];   // 1..5; numeric columns
  stack?: "absolute" | "percent";        // stacked-bar only; "percent" = 100% stacked (#6 row 12)
  // stat:
  tiles?: { valueKey: string; label: string; unit?: string; format?: NumberFormat;
            line?: "labor" | "cash" | "count" | "time" }[];           // 1..6; read from row 0
  // table:
  columns?: { key: string; label: string; format?: NumberFormat }[];  // 1..8
};
type NumberFormat = "integer" | "decimal1" | "decimal2" | "percent1" | "currency0" | "days1" | "compact";
```

Rules, enforced by the backend's pydantic model and mirrored in Zod:

- **chart types** → `xKey` and `series` are required.
- **`stat`** → `tiles` is required.
- **`table`** → `columns` is required.
- Every key must exist in the result's columns, and series/tile keys must be numeric (checked server-side against the stored result; the UI re-checks against `data`).
- No other fields. Unknown fields → invalid.
- Colours come only from the theme's `--chart-1..5` variables, by series index. `format: "percent1"` expects 0–100 values, not 0–1.

### 4.2 `ChartBlock`

```ts
type ChartBlock = {
  spec: ChartSpec;
  status: "ok" | "empty" | "invalid";
  data: Record<string, string | number | null>[];   // already capped/sorted (§4.3); [] when empty/invalid
  overflow: null | { shown: number; total: number; totalIsLowerBound: boolean };
  emptyReason?: string;                              // status=empty, e.g. "No transitions with n ≥ 30."
  invalidReason?: string;                            // status=invalid, e.g. "series key 'cost' not in result columns"
};
```

### 4.3 Caps, sorting and overflow (who does what)

The backend applies these before sending. The UI never re-sorts or truncates. It only renders and states the overflow.

| type | sort | cap | overflow note (UI renders verbatim) |
|---|---|---|---|
| `hbar`, `bar`, `grouped-bar`, `stacked-bar` (categorical x) | by `series[0]` descending, unless the source query had `ORDER BY` | **20** | "Showing top {shown} of {total}{+ if lower bound}. Omitted rows aren't missing data." |
| `area`, `line` with a time-like `xKey` | by `xKey` ascending | 366 points (backend re-buckets to a coarser period if exceeded) | none, or "Bucketed by {period}" in the caption |
| `line` with categorical x (e.g. quantiles) | as-is | 20 | as categorical |
| `histogram` | by bucket order | none (the backend chooses ≤ 20 buckets) | none |
| `stat` | — | row 0 only | none |
| `table` | as the query returned | **20 rows inline** | "Showing {shown} of {total}." plus a "Show all" button that pages `GET /api/results/{id}` |

`total` comes from the backend: the row count, or `count(*)` of the query when MotherDuck truncated at 1,024. If that count fails, `total=1024, totalIsLowerBound=true`.

### 4.4 States in the UI (assistant-ui tool UI)

| condition | UI |
|---|---|
| between `tool-input-start` and `tool-output-available` | skeleton card with the tool's label + the latest `data-status.message` |
| `block.status = "ok"` | chart/table + caption + overflow note |
| `block.status = "empty"` | an explicit empty card: title + `emptyReason`. **Not** an error; the model may legitimately answer "none" |
| `block.status = "invalid"`, or the block fails the UI's Zod parse | an error card "Couldn't draw this chart" + reason (collapsed). The rest of the message still renders; never crash |
| unknown `type` | treat as `table` if `data` has rows, else the error card (#9: `table` is the fallback) |
| `tool-output-error` | the step shows a red "Tool failed" line; the turn continues |

---

## 5. Tool payloads (`input` on `tool-input-available`, `output` on `tool-output-available`)

`output` is always the backend's UI artifact. It is **not** the text the LLM saw. Every `output` has a `kind` discriminator.

### 5.1 `get_schema`

```jsonc
// input
{ "section": "overview" }
// output
{ "kind": "schema", "datasetId": "om", "summary": "6 object types · 11 activities · 21,008 events · Apr 2023–Mar 2024" }
```

UI: a collapsed step "Read the dataset schema", with the summary.

### 5.2 `run_sql`

```jsonc
// input
{ "query": "SELECT activity, count(*) AS n FROM events GROUP BY ALL ORDER BY n DESC",
  "purpose": "Count events per activity" }

// output — success
{ "kind": "sql",
  "status": "ok",                                   // "ok" | "empty" | "error"
  "purpose": "Count events per activity",
  "query": "SELECT activity, count(*) AS n FROM events GROUP BY ALL ORDER BY n DESC LIMIT 500",   // as executed (LIMIT may be injected)
  "resultId": "r_3f9a1c07de",
  "columns": [{"key":"activity","type":"VARCHAR"},{"key":"n","type":"BIGINT"}],
  "rowCount": 11, "total": 11, "totalIsLowerBound": false,
  "preview": [{"activity":"pick item","n":7659}, {"activity":"confirm order","n":2000}],   // ≤ 20 rows
  "warnings": [],                                   // OCEL warnings, sanitized strings
  "elapsedMs": 41 }

// output — validation/execution error (recoverable; the model sees the located error and may retry)
{ "kind": "sql", "status": "error", "purpose": "...", "query": "...",
  "error": { "kind": "retryable", "stage": "explain", "errorType": "BinderException",
             "message": "Referenced column \"actvity\" not found in FROM clause!",
             "line": 1, "fragment": "SELECT actvity, count(*)", "hint": "Did you mean \"activity\"?" } }
```

UI: SQL collapsed by default, with a one-line result summary ("11 rows", "0 rows", or "Error: unknown column — retrying"), the warnings as a muted note, and the `preview` as a small table when expanded. **No chart.** Charts from SQL come only via `render_chart`.

### 5.3 `run_analysis`

```jsonc
// input
{ "analysis": "bottlenecks", "object_type": "orders", "params": { "top_k": 8, "min_support": 30 } }

// output
{ "kind": "analysis",
  "analysis": "bottlenecks",
  "objectType": "orders",
  "unitLabel": "per order",
  "engine": "sql",                                  // "sql" | "pm4py" | "mixed" (shown as a tiny tag)
  "blocks": [
    { "spec": { "type": "hbar", "title": "Longest waits between steps", "resultId": "r_a01b2c3d4e",
                "xKey": "transition",
                "series": [{ "key": "days", "label": "Mean wait (days)", "format": "days1" }],
                "caption": "Mean wait between consecutive steps, per order. n = transitions observed; edges with n < 30 hidden." },
      "status": "ok",
      "data": [ { "transition": "package delivered → payment reminder", "days": 13.9, "n": 412 } ],
      "overflow": { "shown": 8, "total": 17, "totalIsLowerBound": false } }
  ] }
```

(Example values are illustrative. The real `orders` numbers come from the golden SQL; critique B4.)

Block layouts per analysis (type fixed by #6, `xKey`/`series` fixed by the backend):

| analysis | blocks, in order |
|---|---|
| overview | `stat` tiles (cases, events, variants, deviation %, rework %, mean events/case) · `table` start/end activities `[activity, role, count]` |
| variants | `hbar` top variants `[variant, count, pct]` · `stacked-bar` `stack:"percent"` `[name, happy, deviating]` |
| activity_frequency | `hbar` `[activity, count]` |
| throughput | `area` `[period, cases]` |
| durations | `line` quantiles `[q, days]` · `histogram` `[bucket, cases]` |
| bottlenecks | `hbar` `[transition, days, n]` (n shown in the tooltip and caption) |
| rework | `stat` (rework %) · `grouped-bar` `[activity, extra, cases]` |
| resources | `stat` (resource coverage %) · `hbar` `[resource, events]` · `bar` `[role, events]` · `table` top handovers `[from, to, count]` |

UI: the step line "Ran analysis: Bottlenecks (per order)", then each block rendered in order.

### 5.4 `render_chart`

```jsonc
// input — exactly a ChartSpec (§4.1)
{ "type": "hbar", "title": "Events per activity", "resultId": "r_3f9a1c07de",
  "xKey": "activity", "series": [{ "key": "n", "label": "Events" }],
  "caption": "All events in the log, by activity." }

// output
{ "kind": "chart", "block": { /* ChartBlock, §4.2 */ } }
```

If the spec is invalid against the stored result, the output is `{"kind":"chart","block":{"spec":…,"status":"invalid","data":[],"overflow":null,"invalidReason":"…"}}`, and the model separately gets a retryable error listing the valid columns. If the `resultId` is unknown for this thread → `status:"invalid"`, `invalidReason:"unknown resultId"`.

### 5.5 `cost_model`

```jsonc
// input (estimate)
{ "action": "estimate", "object_type": "orders", "automate_activities": ["payment reminder"] }

// output
{ "kind": "cost",
  "action": "estimate",
  "blocks": [
    { "spec": { "type": "stat", "title": "Automating payment reminders", "resultId": "r_c0ffee0001",
                "tiles": [
                  { "valueKey": "orders_affected", "label": "Orders with reminders", "format": "integer", "line": "count" },
                  { "valueKey": "labor_saving_year", "label": "Labor saved / year (est.)", "format": "currency0", "line": "labor" },
                  { "valueKey": "receivables_at_stake", "label": "Order value in reminder loop", "format": "currency0", "line": "cash" } ],
                "caption": "Labor and cash are separate levers. Currency units as in the log." },
      "status": "ok", "data": [ { "orders_affected": 443, "labor_saving_year": 0, "receivables_at_stake": 0 } ], "overflow": null },
    { "spec": { "type": "table", "title": "Assumptions (editable)", "resultId": "r_c0ffee0002",
                "columns": [ {"key":"assumption","label":"Assumption"}, {"key":"value","label":"Value"}, {"key":"source","label":"Source"} ] },
      "status": "ok",
      "data": [ { "assumption": "AR clerk hourly rate", "value": "45", "source": "default" },
                { "assumption": "Handling per reminder (min)", "value": "6", "source": "default" },
                { "assumption": "Exception rate", "value": "15%", "source": "default" },
                { "assumption": "Annualized from", "value": "354 days of log", "source": "log" } ],
      "overflow": null } ],
  "assumptionsChanged": false }
```

(Tile values above are placeholders. Never hard-code; they come from the estimate.)

An `estimate` also carries `whatIf`, the editable inputs behind it: `{objectType, automateActivities, exceptionRate,
currency, activities: [{name, minutes, role}], roles: [{role, rate}], userSet: [...]}`. The UI turns it into inline
controls; edits go to `POST /api/threads/{id}/cost` with `{toolCallId, objectType, automateActivities, overrides:
{role_rates?, handling_minutes?, exception_rate?}}` (or `reset: true`), which returns a new `CostOutput`, replaces the
stored tool output (reloads show the user's numbers) and stores the assumptions in the thread so later turns use them.

`action: "get"` → only the assumptions table block. `action: "set"` → the table with `source: "you"` on changed rows, and `assumptionsChanged: true`.

### 5.6 `todo_write`

```jsonc
// input
{ "todos": [ { "id": "1", "content": "Find the longest waits", "status": "in_progress" },
             { "id": "2", "content": "Size the cost of the top wait", "status": "pending" } ] }
// output
{ "kind": "todos", "count": 2 }
```

The UI renders the list from the accompanying `data-todos` event (a pinned checklist above the answer), not from this output.

---

## 6. Resolving a `resultId` to rows

```jsonc
// GET /api/results/r_3f9a1c07de?threadId=th_8c1e…&offset=0&limit=200 → ResultPage
{ "resultId": "r_3f9a1c07de", "datasetId": "om",
  "columns": [{"key":"activity","type":"VARCHAR"},{"key":"n","type":"BIGINT"}],
  "rows": [{"activity":"pick item","n":7659}],
  "offset": 0, "limit": 200, "storedRows": 11, "total": 11, "totalIsLowerBound": false }
```

- ResultIds are **thread-scoped**. A wrong thread → `404 {"error":{"code":"result_not_found"}}`.
- Stored rows are capped at 1,024 (the MotherDuck cap). `total` may be larger, with `totalIsLowerBound` set.
- Retention is 7 days. After that, re-rendering a reloaded thread shows the block's error state "result expired".
- Normal rendering **never needs this endpoint**, because blocks carry their (capped) `data` inline. It exists for "Show all rows" and for reloading history when an inline payload was compacted.

`GET /api/threads/{id}` returns history as assistant-ui-compatible message parts: text parts plus tool parts with their `input` and `output` exactly as streamed. Reloaded threads render identically.

---

## 7. Errors and empty states (summary)

| situation | wire | UI |
|---|---|---|
| SQL invalid (parse/bind) | `tool-output-available` with `sql.status="error"` | step shows the located error, collapsed; the model usually retries in the next step |
| SQL returns 0 rows | `sql.status="empty"` | "0 rows" step; no retry implied |
| analysis yields nothing (e.g. no edges with n ≥ 30) | `block.status="empty"` + `emptyReason` | empty card |
| chart spec doesn't match the result | `block.status="invalid"` | error card, message continues |
| tool crashed | `tool-output-error` | red step line |
| per-turn tool-call cap hit | `data-usage.limitHit` set; the model's final text explains | subtle "answer limited to N steps" note |
| provider down or out of credit | `error {code}` then `finish` | banner + retry button (`provider_unavailable`) or "demo out of credit" (`budget_exhausted`) |

---

## 8. Fixture streams (shared contract tests)

`contracts/fixtures/` holds JSONL files, one event per line, exactly as sent after `data: `:

- `bottleneck_turn.jsonl`: todo → `run_analysis` (bottlenecks) → text.
- `sql_retry_turn.jsonl`: `run_sql` binder error → corrected `run_sql` → `render_chart` → text.
- `empty_and_invalid.jsonl`: an empty analysis block, then an invalid render_chart.
- `budget_limit.jsonl`: caps hit → `data-usage.limitHit = "tool_calls"`.
- `provider_error.jsonl`: `error` mid-turn.

**Backend test:** the API with a fake graph must emit byte-identical event sequences, ignoring ids and timestamps. **Frontend test:** the mock adapter replays these files, and the tool UIs must render each state.

Abbreviated `bottleneck_turn.jsonl`:

```jsonl
{"type":"start","messageId":"msg_a_01"}
{"type":"start-step"}
{"type":"tool-input-start","toolCallId":"call_1","toolName":"run_analysis"}
{"type":"tool-input-available","toolCallId":"call_1","toolName":"run_analysis","input":{"analysis":"bottlenecks","object_type":"orders","params":{"top_k":8,"min_support":30}}}
{"type":"data-status","data":{"toolCallId":"call_1","phase":"running_analysis","message":"Measuring waits between steps…"},"transient":true}
{"type":"tool-output-available","toolCallId":"call_1","output":{"kind":"analysis","analysis":"bottlenecks","objectType":"orders","unitLabel":"per order","engine":"sql","blocks":[{"spec":{"type":"hbar","title":"Longest waits between steps","resultId":"r_a01b2c3d4e","xKey":"transition","series":[{"key":"days","label":"Mean wait (days)","format":"days1"}],"caption":"Per order; edges with n < 30 hidden."},"status":"ok","data":[{"transition":"package delivered → payment reminder","days":13.9,"n":412}],"overflow":{"shown":1,"total":17,"totalIsLowerBound":false}}]}}
{"type":"finish-step"}
{"type":"start-step"}
{"type":"text-start","id":"t_1"}
{"type":"text-delta","id":"t_1","delta":"Orders wait longest between delivery and the first payment reminder…"}
{"type":"text-end","id":"t_1"}
{"type":"finish-step"}
{"type":"data-usage","data":{"llmCalls":2,"toolCalls":1,"inputTokens":18234,"outputTokens":412,"costUsd":0.011,"limitHit":null,"model":"z-ai/glm-4.6"}}
{"type":"finish"}
```

---

## 9. If the LangGraph runtime is kept instead (mapping)

If assistant-ui's `@assistant-ui/react-langgraph` and a LangGraph Server are chosen, the **payloads in §4–§6 stay identical**:

| this contract | LangGraph Server stream |
|---|---|
| `text-delta` | `messages` stream-mode chunks (`AIMessageChunk.content`) |
| `tool-input-available` | `AIMessage.tool_calls[i]` (`args` = `input`) |
| `tool-output-available.output` | `ToolMessage.artifact` (must be JSON-serializable; assistant-ui reads tool results from `ToolMessage.content`, so either put the artifact JSON in `content` and keep the LLM text out of the UI, or adapt in the frontend: **verify**) |
| `data-status`, `data-todos`, `data-usage` | `custom` stream-mode events emitted via `get_stream_writer()` |
| endpoints §1 | LangGraph's `/threads` and `/runs/stream`; dataset in thread metadata; `/api/results` stays a separate FastAPI route |

The cost of this path is running and hosting a LangGraph Server (critique B5).
