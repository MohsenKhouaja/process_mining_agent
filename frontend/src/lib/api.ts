import { z } from "zod";
import { CostOutput, DatasetList, type Dataset } from "./wire/schema";
import type { Overrides } from "./whatif";
import type { StoredMessage } from "./wire/reducer";

/** All calls are same-origin: a Next route handler proxies /api/* to the backend (adds the shared secret). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Shown when the server answers with something that isn't one of its own errors (a proxy page, a crash, a timeout). */
export const SERVER_DOWN = "The analysis server isn't answering right now.";

/** Our backend's errors carry a plain message; anything else (HTML from a proxy, an empty 502) gets one fixed sentence, never a status code. */
export async function failure(r: Response): Promise<ApiError> {
  try {
    const j = (await r.json()) as { error?: { code?: string; message?: string } };
    if (j.error?.message) return new ApiError(r.status, j.error.code ?? "http_error", j.error.message);
  } catch {
    /* not JSON */
  }
  return new ApiError(r.status, "http_error", SERVER_DOWN);
}

export async function fetchDatasets(): Promise<{ datasets: Dataset[]; defaultId: string }> {
  const r = await fetch("/api/datasets");
  if (!r.ok) throw await failure(r);
  return DatasetList.parse(await r.json());
}

export async function createThread(datasetId: string): Promise<string> {
  const r = await fetch("/api/threads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ datasetId }),
  });
  if (!r.ok) throw await failure(r);
  return ((await r.json()) as { threadId: string }).threadId;
}

export type StoredThread = { datasetId: string; running?: boolean; messages: StoredMessage[] };

export async function fetchThread(id: string): Promise<StoredThread | null> {
  const r = await fetch(`/api/threads/${id}`);
  if (r.status === 404) return null;
  if (!r.ok) throw await failure(r);
  return (await r.json()) as StoredThread;
}

/** Follow a running turn from event index `from`. Null when the backend has no turn for this thread (204). */
export async function reattachTurn(threadId: string, from: number, turn: string | null, signal?: AbortSignal): Promise<Response | null> {
  const q = new URLSearchParams({ from: String(from), ...(turn ? { turn } : {}) });
  const r = await fetch(`/api/threads/${threadId}/stream?${q}`, { signal, cache: "no-store" });
  if (r.status === 204 || r.status === 404) return null;
  if (!r.ok || !r.body) throw await failure(r);
  return r;
}

/**
 * Stop button: closing the connection no longer stops a turn on the backend. Resolves once the turn has stopped:
 * true when a running turn was stopped, false when there was nothing left to stop (it had already finished).
 */
export async function cancelTurn(threadId: string): Promise<boolean> {
  try {
    const r = await fetch(`/api/threads/${threadId}/cancel`, { method: "POST" });
    if (!r.ok) return true;
    const j = (await r.json()) as { cancelled?: unknown };
    return j.cancelled !== false;
  } catch {
    return true; // best effort: assume it stopped
  }
}

export type ResultPage = { rows: Record<string, string | number | null>[]; total: number; totalIsLowerBound: boolean };
export async function fetchResult(threadId: string, resultId: string, limit = 200): Promise<ResultPage> {
  const r = await fetch(`/api/results/${resultId}?threadId=${encodeURIComponent(threadId)}&limit=${limit}`);
  if (!r.ok) throw await failure(r);
  return (await r.json()) as ResultPage;
}

export async function openChat(threadId: string, datasetId: string, id: string, text: string, signal: AbortSignal, retry = false): Promise<Response> {
  const r = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ threadId, datasetId, message: { id, text }, ...(retry ? { retry: true } : {}) }),
    signal,
  });
  if (!r.ok || !r.body) throw await failure(r);
  return r;
}

export const ThreadSummary = z.object({
  threadId: z.string(),
  datasetId: z.string(),
  createdAt: z.union([z.string(), z.number()]).nullish(),
  updatedAt: z.union([z.string(), z.number()]).nullish(),
  title: z.string().nullish(),
  messageCount: z.number().nullish(),
});
export type ThreadSummary = z.infer<typeof ThreadSummary>;

/**
 * Summaries for exactly these conversation ids (the server cannot list anyone else's).
 * Returns null when the endpoint is missing or unusable (404/405, network, bad body), so callers show an empty history instead of failing.
 */
export async function fetchThreadSummaries(ids: string[]): Promise<ThreadSummary[] | null> {
  if (ids.length === 0) return [];
  try {
    const r = await fetch(`/api/threads?ids=${ids.slice(0, 50).map(encodeURIComponent).join(",")}`);
    if (!r.ok) return null;
    const parsed = z.object({ threads: z.array(z.unknown()) }).safeParse(await r.json());
    if (!parsed.success) return null;
    return parsed.data.threads.flatMap((t) => {
      const p = ThreadSummary.safeParse(t);
      return p.success ? [p.data] : [];
    });
  } catch {
    return null;
  }
}

/** The cost card's what-if: recompute the estimate with these numbers (no model call); they also carry into later questions. */
export async function runWhatIf(
  threadId: string,
  body: { toolCallId: string; objectType: string; automateActivities: string[]; overrides?: Overrides; reset?: boolean },
): Promise<CostOutput> {
  const r = await fetch(`/api/threads/${threadId}/cost`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw await failure(r);
  return CostOutput.parse(await r.json());
}
