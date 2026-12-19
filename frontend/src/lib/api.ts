import { z } from "zod";
import { DatasetList, type Dataset } from "./wire/schema";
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

async function failure(r: Response): Promise<ApiError> {
  try {
    const j = (await r.json()) as { error?: { code?: string; message?: string } };
    return new ApiError(r.status, j.error?.code ?? "http_error", j.error?.message ?? `Request failed (${r.status})`);
  } catch {
    return new ApiError(r.status, "http_error", `Request failed (${r.status})`);
  }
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

export async function fetchThread(id: string): Promise<{ datasetId: string; messages: StoredMessage[] } | null> {
  const r = await fetch(`/api/threads/${id}`);
  if (r.status === 404) return null;
  if (!r.ok) throw await failure(r);
  return (await r.json()) as { datasetId: string; messages: StoredMessage[] };
}

export type ResultPage = { rows: Record<string, string | number | null>[]; total: number; totalIsLowerBound: boolean };
export async function fetchResult(threadId: string, resultId: string, limit = 200): Promise<ResultPage> {
  const r = await fetch(`/api/results/${resultId}?threadId=${encodeURIComponent(threadId)}&limit=${limit}`);
  if (!r.ok) throw await failure(r);
  return (await r.json()) as ResultPage;
}

export async function openChat(threadId: string, datasetId: string, id: string, text: string, signal: AbortSignal): Promise<Response> {
  const r = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ threadId, datasetId, message: { id, text } }),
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
