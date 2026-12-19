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
