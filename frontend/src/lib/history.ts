/** This browser's own list of conversations (ids only; titles and times come from the server). Pure logic, no React. */
export type Entry = { threadId: string; datasetId: string };
export type HistoryState = { threads: Entry[]; active: string | null };

export const HISTORY_KEY = "observe-history";
export const LEGACY_KEY = "observe-thread";
export const MAX_THREADS = 50;

const isEntry = (e: unknown): e is Entry => !!e && typeof e === "object" && typeof (e as Entry).threadId === "string" && typeof (e as Entry).datasetId === "string" && !!(e as Entry).threadId;

export const emptyHistory = (): HistoryState => ({ threads: [], active: null });

/** Reads the stored history; falls back to migrating the old single-thread pointer. Never throws. */
export function parseHistory(raw: string | null, legacyRaw: string | null = null): HistoryState {
  try {
    if (raw) {
      const j = JSON.parse(raw) as { threads?: unknown; active?: unknown };
      const seen = new Set<string>();
      const threads = (Array.isArray(j.threads) ? j.threads : []).filter(isEntry).filter((e) => !seen.has(e.threadId) && !!seen.add(e.threadId)).slice(0, MAX_THREADS);
      const active = typeof j.active === "string" && threads.some((t) => t.threadId === j.active) ? j.active : null;
      return { threads: threads.map(({ threadId, datasetId }) => ({ threadId, datasetId })), active };
    }
    if (legacyRaw) {
      const e = JSON.parse(legacyRaw) as unknown;
      if (isEntry(e)) return { threads: [{ threadId: e.threadId, datasetId: e.datasetId }], active: e.threadId };
    }
  } catch {
    /* unreadable storage starts empty */
  }
  return emptyHistory();
}

/** Adds (or moves) a conversation to the front, newest first, capped. */
export function addEntry(s: HistoryState, e: Entry, makeActive = true): HistoryState {
  const rest = s.threads.filter((t) => t.threadId !== e.threadId);
  return { threads: [{ threadId: e.threadId, datasetId: e.datasetId }, ...rest].slice(0, MAX_THREADS), active: makeActive ? e.threadId : s.active };
}

export function removeEntry(s: HistoryState, threadId: string): HistoryState {
  return { threads: s.threads.filter((t) => t.threadId !== threadId), active: s.active === threadId ? null : s.active };
}

/** Undo of a removal: puts the conversation back where it was in the list (not made active). */
export function restoreEntry(s: HistoryState, e: Entry, index: number): HistoryState {
  const rest = s.threads.filter((t) => t.threadId !== e.threadId);
  const at = Math.max(0, Math.min(index, rest.length));
  return { threads: [...rest.slice(0, at), { threadId: e.threadId, datasetId: e.datasetId }, ...rest.slice(at)].slice(0, MAX_THREADS), active: s.active };
}

export const setActive = (s: HistoryState, threadId: string | null): HistoryState => ({ ...s, active: threadId });

export const activeEntry = (s: HistoryState): Entry | null => s.threads.find((t) => t.threadId === s.active) ?? null;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function loadHistory(store: Store): HistoryState {
  try {
    const s = parseHistory(store.getItem(HISTORY_KEY), store.getItem(LEGACY_KEY));
    if (store.getItem(LEGACY_KEY) !== null) {
      store.setItem(HISTORY_KEY, JSON.stringify(s));
      store.removeItem(LEGACY_KEY);
    }
    return s;
  } catch {
    return emptyHistory(); // storage blocked (private mode)
  }
}

export function saveHistory(store: Store, s: HistoryState): void {
  try {
    store.setItem(HISTORY_KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

/** "just now", "5 min ago", "2 h ago", "3 d ago", then a short date. */
export function relativeTime(when: string | number | undefined | null, now: number = Date.now()): string {
  if (when === undefined || when === null) return "";
  const t = typeof when === "number" ? (when < 1e12 ? when * 1000 : when) : Date.parse(when);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
