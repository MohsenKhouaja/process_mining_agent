"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, SERVER_DOWN, cancelTurn, createThread, fetchDatasets, fetchThread, fetchThreadSummaries, openChat, reattachTurn, type StoredThread, type ThreadSummary } from "./api";
import { chooseBoot, onReturn } from "./boot";
import { activeEntry, addEntry, emptyHistory, loadHistory, removeEntry, restoreEntry, saveHistory, setActive, type Entry, type HistoryState } from "./history";
import { followTurn } from "./wire/resume";
import { applyEvent, newTurn, turnFromStored, type AssistantTurn, type WireEvent } from "./wire/reducer";
import type { Dataset } from "./wire/schema";

export type UiMessage = { id: string; role: "user"; text: string } | { id: string; role: "assistant"; turn: AssistantTurn };

export type Conversation = { threadId: string; datasetId: string; title: string | null; updatedAt: string | number | null; messageCount: number | null; active: boolean };

const toMessages = (t: Pick<StoredThread, "messages">): UiMessage[] =>
  t.messages.map((m) => (m.role === "user" ? { id: m.id, role: "user" as const, text: m.parts.map((p) => (p.type === "text" ? p.text : "")).join("") } : { id: m.id, role: "assistant" as const, turn: turnFromStored(m) }));
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

/** The conversation just removed from this device, kept for a few seconds so it can be undone. */
export type Removed = { entry: Entry; index: number; title: string | null; wasOpen: boolean };

export type ChatState = {
  datasets: Dataset[];
  dataset: Dataset | null;
  threadId: string | null;
  messages: UiMessage[];
  running: boolean;
  loadError: string | null;
  notice: string | null;
  /** This browser's conversations, newest first, with server-side titles and times when available. */
  conversations: Conversation[];
  historyReady: boolean;
  openConversation: (threadId: string) => Promise<void>;
  removeConversation: (threadId: string) => void;
  removed: Removed | null;
  undoRemove: () => void;
  dismissRemoved: () => void;
  select: (datasetId: string) => void;
  send: (text: string, opts?: { retry?: boolean }) => Promise<void>;
  cancel: () => void;
  retry: () => void;
  newConversation: () => void;
  /** A question handed over by a link (`/app?q=…`), waiting in the composer for the visitor to send or edit. */
  draft: string | null;
  clearDraft: () => void;
};

/** `?q=` from the address: trimmed, capped, or null. */
export function draftFrom(search: string): string | null {
  const q = new URLSearchParams(search).get("q")?.trim();
  return q ? q.slice(0, 500) : null;
}

export function useObserveChat(): ChatState {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetId, setDatasetId] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [running, setRunning] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [hist, setHist] = useState<HistoryState>(emptyHistory);
  const [summaries, setSummaries] = useState<Record<string, ThreadSummary>>({});
  const [historyReady, setHistoryReady] = useState(false);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const histRef = useRef<HistoryState>(emptyHistory());
  const abort = useRef<AbortController | null>(null);
  const lastText = useRef<string>("");
  const threadRef = useRef<string | null>(null);
  /** A Stop in flight: the next question waits for it, or the backend would refuse it as still running. */
  const stopping = useRef<Promise<void> | null>(null);
  /** Set once the first boot finishes; the boot effect runs again whenever Next shows this kept-alive page again. */
  const booted = useRef(false);
  const idsRef = useRef<string[]>([]);
  const datasetRef = useRef<string | null>(null);
  useEffect(() => {
    datasetRef.current = datasetId;
  }, [datasetId]);
  const setThread = useCallback((id: string | null) => {
    threadRef.current = id;
    setThreadId(id);
  }, []);

  /** Single place that changes the remembered list: state, ref and localStorage stay in step. */
  const commit = useCallback((f: (s: HistoryState) => HistoryState) => {
    const next = f(histRef.current);
    histRef.current = next;
    setHist(next);
    try {
      saveHistory(localStorage, next);
    } catch {
      /* private mode */
    }
  }, []);

  const refreshSummaries = useCallback(async () => {
    const ids = histRef.current.threads.map((t) => t.threadId);
    const list = await fetchThreadSummaries(ids);
    if (list === null) return; // endpoint missing or unreachable: keep what we have
    const known = new Map(list.map((x) => [x.threadId, x]));
    setSummaries(Object.fromEntries(known));
    // the server no longer has these (for example its database was reset): drop them, but never the open one
    const gone = ids.filter((id) => !known.has(id) && id !== histRef.current.active);
    if (gone.length && list.length) commit((st) => gone.reduce(removeEntry, st));
  }, [commit]);


  const reset = useCallback(
    (id: string) => {
      abort.current?.abort();
      setDatasetId(id);
      setThread(null);
      setMessages([]);
      setRunning(false);
      setNotice(null);
      commit((st) => setActive(st, null));
    },
    [commit, setThread],
  );

  // A conversation is bound to one dataset (API_CONTRACT S7): switching starts a new one.
  const select = useCallback((id: string) => id !== datasetId && reset(id), [datasetId, reset]);
  const newConversation = useCallback(() => datasetId && reset(datasetId), [datasetId, reset]);

  const patchTurn = useCallback((id: string, f: (t: AssistantTurn) => AssistantTurn) => {
    setMessages((ms) => ms.map((m) => (m.id === id && m.role === "assistant" ? { ...m, turn: f(m.turn) } : m)));
  }, []);

  /**
   * Runs one assistant turn into message `asstId`: opens it (POST /api/chat, or nothing when reattaching), then follows
   * it across the backend's time slices and any dropped connection until it finishes. Events are applied once per
   * animation frame, so a fast stream doesn't re-render the whole thread for every token.
   */
  const runTurn = useCallback(
    async (asstId: string, threadOf: () => string | null, open: (signal: AbortSignal) => Promise<Response | null>) => {
      setRunning(true);
      const ctl = new AbortController();
      abort.current = ctl;
      const pending: WireEvent[] = [];
      let timer: number | null = null;
      const flush = () => {
        timer = null;
        if (!pending.length) return;
        const evs = pending.splice(0);
        patchTurn(asstId, (t) => evs.reduce(applyEvent, t));
      };
      const schedule = () => {
        if (timer !== null) return;
        timer = document.visibilityState === "hidden" ? window.setTimeout(flush, 200) : requestAnimationFrame(flush);
      };
      try {
        const first = await open(ctl.signal);
        await followTurn({
          first,
          reattach: async (from, turn) => {
            const tid = threadOf();
            return tid ? reattachTurn(tid, from, turn, ctl.signal) : null;
          },
          onEvents: (evs) => {
            pending.push(...evs);
            schedule();
          },
          signal: ctl.signal,
        });
        flush();
        patchTurn(asstId, (t) => ({ ...t, done: true }));
      } catch (e) {
        flush();
        if (ctl.signal.aborted) {
          // Stop (or leaving the conversation): keep what arrived and say it was stopped
          patchTurn(asstId, (t) => ({ ...t, done: true, stopped: !t.done }));
        } else {
          const msg =
            e instanceof ApiError
              ? e.code === "turn_in_progress"
                ? "The previous answer is still running."
                : e.message
              : "Lost the connection to the server.";
          patchTurn(asstId, (t) => ({ ...t, done: true, error: { errorText: msg, code: e instanceof ApiError ? e.code : "network" } }));
        }
      } finally {
        if (timer !== null) {
          cancelAnimationFrame(timer);
          clearTimeout(timer);
        }
        if (abort.current === ctl) {
          setRunning(false);
          abort.current = null;
        }
        void refreshSummaries();
      }
    },
    [patchTurn, refreshSummaries],
  );

  /** Shows a turn that is still running on the server (page reload or reopening a conversation mid-answer). */
  const attach = useCallback(
    (tid: string) => {
      const asstId = uid("msg_a");
      setMessages((ms) => [...ms, { id: asstId, role: "assistant", turn: newTurn(asstId) }]);
      void runTurn(asstId, () => tid, async () => null);
    },
    [runTurn],
  );

  // Boot: dataset registry, then restore the last conversation if the server still has it.
  useEffect(() => {
    if (booted.current) {
      // Not a fresh mount: Next (cacheComponents) kept /app alive while the user was on the landing page, and its
      // effects re-run when it is shown again. State is intact; only a deep link to another company changes it.
      const wanted = new URLSearchParams(location.search).get("dataset");
      const q = draftFrom(location.search);
      if (wanted || q) history.replaceState(null, "", location.pathname);
      if (q) setDraft(q);
      const { switchTo } = onReturn({ ids: idsRef.current, wanted, current: datasetRef.current });
      if (switchTo) reset(switchTo);
      void refreshSummaries();
      return;
    }
    let dead = false;
    (async () => {
      try {
        const reg = await fetchDatasets();
        if (dead) return;
        setDatasets(reg.datasets);
        idsRef.current = reg.datasets.map((d) => d.id);
        let chosen = reg.defaultId;
        let h = emptyHistory();
        try {
          h = loadHistory(localStorage);
        } catch {
          /* storage blocked */
        }
        try {
          const saved = activeEntry(h);
          const wanted = new URLSearchParams(location.search).get("dataset");
          const q = draftFrom(location.search);
          if (q) setDraft(q); // filled in, never sent on its own: a link alone shouldn't start an answer
          const plan = chooseBoot({ ids: reg.datasets.map((d) => d.id), defaultId: reg.defaultId, wanted, saved });
          chosen = plan.datasetId;
          if (wanted || q) history.replaceState(null, "", location.pathname); // the link has done its job; a reload should restore as usual
          if (plan.tryRestore && saved) {
            const t = await fetchThread(saved.threadId);
            if (t && !dead) {
              chosen = t.datasetId;
              setThread(saved.threadId);
              setMessages(toMessages(t));
              if (t.running) attach(saved.threadId);
            } else if (!t) h = removeEntry(h, saved.threadId);
          } else if (h.active) h = setActive(h, null); // opened on a different dataset: no conversation is open
        } catch {
          /* a stale or unreadable saved thread just starts fresh */
        }
        if (dead) return;
        booted.current = true;
        histRef.current = h;
        setHist(h);
        saveHistory(localStorage, h);
        setHistoryReady(true);
        void refreshSummaries();
        if (!dead) setDatasetId(chosen);
      } catch (e) {
        if (!dead) setLoadError(e instanceof ApiError ? e.message : SERVER_DOWN);
      }
    })();
    return () => {
      dead = true;
    };
  }, [refreshSummaries, attach, setThread, reset]);

  const send = useCallback(
    async (text: string, opts: { retry?: boolean } = {}) => {
      const clean = text.trim();
      if (!clean || running || !datasetId) return;
      lastText.current = clean;
      setNotice(null);
      const userId = uid("msg_u");
      const asstId = uid("msg_a");
      setMessages((ms) => [...ms, { id: userId, role: "user", text: clean }, { id: asstId, role: "assistant", turn: newTurn(asstId) }]);
      let tid = threadId;
      await runTurn(asstId, () => tid, async (signal) => {
        if (!tid) {
          tid = await createThread(datasetId);
          setThread(tid);
        }
        commit((st) => addEntry(st, { threadId: tid!, datasetId })); // newest first; also marks it open
        if (stopping.current) await stopping.current;
        return openChat(tid, datasetId, userId, clean, signal, !!opts.retry);
      });
    },
    [datasetId, running, threadId, runTurn, commit, setThread],
  );

  const cancel = useCallback(() => {
    abort.current?.abort();
    const tid = threadRef.current;
    if (!tid) return;
    const p = cancelTurn(tid)
      .then(async (cancelled) => {
        if (cancelled) return;
        // Nothing was left to stop: the server finished the answer first. Show the finished answer, not a stopped one.
        const t = await fetchThread(tid).catch(() => null);
        if (t && !t.running && threadRef.current === tid) setMessages(toMessages(t));
      })
      .finally(() => {
        if (stopping.current === p) stopping.current = null;
      });
    stopping.current = p;
  }, []);

  const retry = useCallback(() => {
    if (running || !lastText.current) return;
    // drop the failed assistant turn (and its question) so the retry reads as one exchange
    setMessages((ms) => ms.slice(0, Math.max(0, ms.length - 2)));
    void send(lastText.current, { retry: true });
  }, [running, send]);

  const openConversation = useCallback(
    async (id: string) => {
      const entry = histRef.current.threads.find((t) => t.threadId === id);
      if (!entry || id === histRef.current.active) return;
      abort.current?.abort();
      setRunning(false);
      try {
        const t = await fetchThread(id);
        if (!t) {
          commit((st) => removeEntry(st, id));
          setNotice("That conversation is no longer on the server, so it was removed from the list.");
          return;
        }
        setDatasetId(t.datasetId);
        setThread(id);
        setMessages(toMessages(t));
        if (t.running) attach(id);
        setNotice(null);
        commit((st) => setActive(st, id));
      } catch {
        setNotice("Couldn't open that conversation. Check your connection and try again.");
      }
    },
    [commit, attach, setThread],
  );

  const removeConversation = useCallback(
    (id: string) => {
      const wasOpen = histRef.current.active === id;
      const index = histRef.current.threads.findIndex((t) => t.threadId === id);
      const entry = histRef.current.threads[index];
      if (entry) {
        const sm = summaries[id];
        const firstQ = wasOpen ? messages.find((m) => m.role === "user") : undefined;
        setRemoved({ entry, index, wasOpen, title: sm?.title ?? (firstQ && firstQ.role === "user" ? firstQ.text : null) });
      }
      commit((st) => removeEntry(st, id));
      if (wasOpen) {
        abort.current?.abort();
        setThread(null);
        setMessages([]);
        setRunning(false);
      }
    },
    [commit, setThread, summaries, messages],
  );

  const dismissRemoved = useCallback(() => setRemoved(null), []);
  const undoRemove = useCallback(() => {
    if (!removed) return;
    commit((st) => restoreEntry(st, removed.entry, removed.index));
    setRemoved(null);
    if (removed.wasOpen) void openConversation(removed.entry.threadId);
  }, [removed, commit, openConversation]);

  // Keep titles and times fresh when the user comes back to the tab.
  useEffect(() => {
    const on = () => document.visibilityState === "visible" && histRef.current.threads.length > 0 && void refreshSummaries();
    window.addEventListener("focus", on);
    document.addEventListener("visibilitychange", on);
    return () => {
      window.removeEventListener("focus", on);
      document.removeEventListener("visibilitychange", on);
    };
  }, [refreshSummaries]);

  const conversations: Conversation[] = hist.threads.map((t) => {
    const sm = summaries[t.threadId];
    const open = t.threadId === hist.active;
    const firstQ = open ? messages.find((m) => m.role === "user") : undefined;
    return {
      threadId: t.threadId,
      datasetId: sm?.datasetId ?? t.datasetId,
      title: sm?.title ?? (firstQ && firstQ.role === "user" ? firstQ.text : null),
      updatedAt: sm?.updatedAt ?? null,
      messageCount: sm?.messageCount ?? null,
      active: open,
    };
  });

  const dataset = datasets.find((d) => d.id === datasetId) ?? null;
  const clearDraft = useCallback(() => setDraft(null), []);
  return { draft, clearDraft, datasets, dataset, threadId, messages, running, loadError, notice, conversations, historyReady, openConversation, removeConversation, removed, undoRemove, dismissRemoved, select, send, cancel, retry, newConversation };
}
