# Observe frontend

Next.js (App Router) + assistant-ui + shadcn/recharts. A chat over one company's event log: the assistant's steps
(SQL, analyses, cost estimates) stream in, and results are drawn as plain business charts and tables. No process diagrams.

```bash
npm install
cp env.example .env.local        # point it at a running backend
npm run dev                      # http://localhost:3000
npm test                         # unit tests (stream adapter, chart-spec validation, formatting)
npm run build
```

## How it connects

The browser only talks to **same-origin `/api/*`**. `src/app/api/[...path]/route.ts` proxies to the backend and adds the
`x-observe-secret` header server-side (`OBSERVE_BACKEND_URL`, `OBSERVE_SHARED_SECRET`), so there is no CORS, no mixed content,
and the secret never reaches the browser. SSE passes through unbuffered.

## Wire format

The backend streams AI-SDK UI-message-stream parts (`API_CONTRACT.md` at the repo root).

- `src/lib/wire/sse.ts`: incremental `data:` parser.
- `src/lib/wire/reducer.ts`: pure fold of events into one assistant turn (text, tool calls, todos, usage, error). Also rebuilds a turn from stored history.
- `src/lib/wire/schema.ts`: Zod mirror of the chart/tool contract. The model supplies **presentation** (`ChartSpec`); the backend supplies **rows** (`ChartBlock.data`). Colours come from `--chart-1..5`, never from the wire.
- `src/lib/blocks.ts`: decides how a block is drawn (ok / empty / invalid / unknown type falls back to a table).
- `src/lib/useObserveChat.ts`: state + streaming. Feeds assistant-ui through `useExternalStoreRuntime`; tool calls are rendered by `components/tools/ToolStep.tsx`.

Tests replay `contracts/fixtures/*.jsonl`, the same files the backend's tests generate and check.

## Adding a tool UI

1. Add its output shape to `ToolOutput` in `schema.ts`.
2. Add a branch for it in `components/tools/ToolStep.tsx` and a label in `lib/steps.ts`.

## Datasets

`GET /api/datasets` gives the selector and the "About this company" story and starter questions. A conversation is bound to one
dataset; picking another starts a new conversation.
