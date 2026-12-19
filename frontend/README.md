# Observe frontend

Next.js (App Router) + assistant-ui + shadcn/recharts. A chat over one company's event log: the assistant's steps
(SQL, analyses, cost estimates) stream in, and results are drawn as plain business charts and tables. No process diagrams.

```bash
npm install
cp env.example .env.local        # point it at a running backend
npm run dev                      # http://localhost:3000  (landing page; the chat is at /app)
npm test                         # unit tests (stream adapter, chart-spec validation, formatting)
npm run build
```

## Routes

| Route | What |
| --- | --- |
| `/` | Landing page (server components, static). Sections live in `src/components/landing/`. Its example charts are fixture blocks in `landing/examples.ts` (a test checks them against `contracts/fixtures`). |
| `/app` | The chat. `/app?dataset=<id>` opens it on a company (used by the "Ask about this company" links). |
| `/api/*` | Same-origin proxy to the backend (below). |

## Conversation history

The browser keeps only the ids of its own conversations (`observe-history` in localStorage: `{threads: [{threadId, datasetId}], active}`, newest first, capped at 50; the old `observe-thread` key is migrated). Titles and times come from `GET /api/threads?ids=a,b` (the server never lists other people's conversations). If that endpoint is missing (404/405) or fails, the list still works with the ids it has and no titles. "Remove from this device" only edits the local list; the server copy stays. Logic: `src/lib/history.ts`; panel: `src/components/chat/HistoryPanel.tsx` (sidebar from `lg`, native `<dialog>` drawer below).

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
