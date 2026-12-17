# Frontend build prompt — chat UI

> Paste everything below the line into a new Claude Code session.
> This builds the **frontend only**. It is a companion to `kickoff-prompt.md` (the overall plan) and `datasets.md` (the data).
> **Before building:** the `render_chart` contract below (args vs result) must match what the backend agent will emit. If the main planning session has not locked that yet, confirm it with me first.

---

Set up the chat UI for my agent using **assistant-ui** in a **Next.js (App Router) + TypeScript + Tailwind** project with **shadcn/ui**.

## Context (why this is shaped the way it is)

This is the frontend for a process-mining chat agent (the "Observe" step — see `kickoff-prompt.md`). The agent runs on **LangGraph**, has SQL (DuckDB) and process-mining (pm4py) tools, and operates on a **single active dataset at a time**. The two things that make this UI special:

1. It **shows the agent's work** — the SQL it writes, the pm4py calls it makes, and short reasoning summaries — as the conversation streams, not just the final answer.
2. It renders results as **plain-language insights plus simple shadcn charts / tables** — never raw process diagrams (no Petri nets, BPMN, process maps).

## Scope

Frontend only. **Do not build the agent.** Connect to it through a single adapter file so the backend can be swapped. The backend is **LangGraph**, so target assistant-ui's LangGraph runtime (`useLangGraphRuntime` / `@assistant-ui/react-langgraph`) behind that adapter, with the server URL read from env. Until the real agent is ready, add a **mock stream** shaped like a LangGraph stream (emitting text deltas **and** tool-call steps and results), so the step display and tool UIs can be developed and tested against something realistic — not a plain text echo.

## Steps

1. **Read the current assistant-ui docs (assistant-ui.com) and follow them rather than relying on memory.** Scaffold with `npx assistant-ui@latest create`, or `init` if a project already exists. Confirm the LangGraph runtime is the current recommended path for a LangGraph backend; if the docs now recommend something else, follow the docs and tell me what changed.

2. **Streaming chat, end to end:** thread view, composer, loading state, error state, retry/regenerate.

3. **Show the agent's steps.** Render tool calls inline in the thread as they stream — at minimum a readable step for:
   - an `execute_sql` call (show the SQL, collapsed by default, with a result summary), and
   - a pm4py call (show which analysis ran and a one-line summary).
   Use assistant-ui's per-tool UIs, with a sensible **tool fallback** for any tool without a bespoke UI. Reasoning/status text streams above the answer. This step display is a headline feature, not an afterthought.

4. **Dataset selector.** A control in the UI (e.g. header dropdown) that sets the **single active dataset** from a small registry (name + id; descriptions can come later). Selecting one is sent to the backend as the active dataset for the thread and is shown in the thread header. Keep switching **out of the model's hands** (a UI control, not a tool). Reading the registry can be stubbed/local for now.

5. **`render_chart` tool UI** — shadcn chart inline in a message. **The row data comes from the tool _result_ (computed server-side), not from the model's args.** The model supplies only presentation:
   - **Args (Zod):** `type` ("bar" | "line" | "area" | "stacked"), `title`, `xKey`, `series` ({ key, label }[]). **No `data` in the args.**
   - **Result:** `data` (object[]) — the actual query/analysis rows, attached by the backend.
   - Colors come from the theme's **chart CSS variables**, never from tool args.
   - Show a **skeleton** while the call is still streaming; show a clear **error state** if the result fails validation.
   - **Only whitelisted chart types.** Never render model-provided code or JSX. No image/diagram rendering path at all.

6. **`render_table` / stat tile tool UI** — many "what to automate" outputs are a single number or a small table (rework %, deviation %, variant counts, bottleneck durations), not a chart. Same contract: presentation in args, rows/values in the result; skeleton + error states; whitelisted/typed only.

7. **Dark/light mode, responsive layout, basic accessibility** (aria labels, keyboard-friendly composer).

## Quality bar

- **Strict TypeScript, no `any`.** One file per tool UI under `components/tools/`.
- Handle **empty data** and **large datasets** (cap plotted points; summarize overflow).
- The adapter is a **single file** with a clear seam between the mock stream and the real LangGraph URL.
- A few **tests:** Zod schema validation (args) and result validation, plus the chart and table tool UIs rendering (including skeleton and error states).
- Commit in **small steps** with clear messages.

## Deliverable

Working `npm run dev` against the mock stream, plus a short **README** section covering:
- how the UI connects to a backend (the adapter seam; mock vs real LangGraph URL),
- the **tool contract** — model supplies presentation in args, backend supplies rows in the result — and how to add a new tool UI,
- how the dataset selector talks to the backend,
- the key decisions made.

**If the docs differ from this plan, follow the docs and tell me what changed. Ask before adding major dependencies.**
