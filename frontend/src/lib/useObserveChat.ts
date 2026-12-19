"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createThread, fetchDatasets, fetchThread, fetchThreadSummaries, openChat, type ThreadSummary } from "./api";
import { chooseBoot } from "./boot";
import { activeEntry, addEntry, emptyHistory, loadHistory, removeEntry, saveHistory, setActive, type HistoryState } from "./history";
import { SseParser } from "./wire/sse";
import { applyEvent, newTurn, turnFromStored, type AssistantTurn, type WireEvent } from "./wire/reducer";
import type { StoredMessage } from "./wire/reducer";
import type { Dataset } from "./wire/schema";

export type UiMessage = { id: string; role: "user"; text: string } | { id: string; role: "assistant"; turn: AssistantTurn };

export type Conversation = { threadId: string; datasetId: string; title: string | null; updatedAt: string | number | null; messageCount: number | null; active: boolean };

const toMessages = (t: { messages: StoredMessage[] }): UiMessage[] =>
  t.messages.map((m) => (m.role === "user" ? { id: m.id, role: "user" as const, text: m.parts.map((p) => (p.type === "text" ? p.text : "")).join("") } : { id: m.id, role: "assistant" as const, turn: turnFromStored(m) }));
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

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
  select: (datasetId: string) => void;
  send: (text: string) => Promise<void>;
  cancel: () => void;
  retry: () => void;
  newConversation: () => void;
};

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
  const histRef = useRef<HistoryState>(emptyHistory());
  const abort = useRef<AbortController | null>(null);
  const lastText = useRef<string>("");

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

  // Boot: dataset registry, then restore the last conversation if the server still has it.
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const reg = await fetchDatasets();
        if (dead) return;
        setDatasets(reg.datasets);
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
          const plan = chooseBoot({ ids: reg.datasets.map((d) => d.id), defaultId: reg.defaultId, wanted, saved });
          chosen = plan.datasetId;
          if (wanted) history.replaceState(null, "", location.pathname); // the link has done its job; a reload should restore as usual
          if (plan.tryRestore && saved) {
            const t = await fetchThread(saved.threadId);
            if (t && !dead) {
              chosen = t.datasetId;
              setThreadId(saved.threadId);
              setMessages(toMessages(t));
            } else if (!t) h = removeEntry(h, saved.threadId);
          } else if (h.active) h = setActive(h, null); // opened on a different dataset: no conversation is open
        } catch {
          /* a stale or unreadable saved thread just starts fresh */
        }
        if (dead) return;
        histRef.current = h;
        setHist(h);
        saveHistory(localStorage, h);
        setHistoryReady(true);
        void refreshSummaries();
        if (!dead) setDatasetId(chosen);
      } catch (e) {
        if (!dead) setLoadError(e instanceof Error ? e.message : "Could not reach the server.");
      }
    })();
    return () => {
      dead = true;
    };
  }, [refreshSummaries]);

  const reset = useCallback(
    (id: string) => {
      abort.current?.abort();
      setDatasetId(id);
      setThreadId(null);
      setMessages([]);
      setRunning(false);
      setNotice(null);
      commit((st) => setActive(st, null));
    },
    [commit],
  );

  // A conversation is bound to one dataset (API_CONTRACT S7): switching starts a new one.
  const select = useCallback((id: string) => id !== datasetId && reset(id), [datasetId, reset]);
  const newConversation = useCallback(() => datasetId && reset(datasetId), [datasetId, reset]);

  const patchTurn = useCallback((id: string, f: (t: AssistantTurn) => AssistantTurn) => {
    setMessages((ms) => ms.map((m) => (m.id === id && m.role === "assistant" ? { ...m, turn: f(m.turn) } : m)));
  }, []);

  const send = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || running || !datasetId) return;
      lastText.current = clean;
      setNotice(null);
      const userId = uid("msg_u");
      const asstId = uid("msg_a");
      setMessages((ms) => [...ms, { id: userId, role: "user", text: clean }, { id: asstId, role: "assistant", turn: newTurn(asstId) }]);
      setRunning(true);
      const ctl = new AbortController();
      abort.current = ctl;
      let tid = threadId;
      try {
        if (!tid) {
          tid = await createThread(datasetId);
          setThreadId(tid);
        }
        commit((st) => addEntry(st, { threadId: tid!, datasetId })); // newest first; also marks it open
        const res = await openChat(tid, datasetId, userId, clean, ctl.signal);
        const reader = res.body!.getReader();
        const dec = new TextDecoder();
        const parser = new SseParser();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const evs = parser.push(dec.decode(value, { stream: true })) as WireEvent[];
          if (evs.length) patchTurn(asstId, (t) => evs.reduce(applyEvent, t));
        }
        patchTurn(asstId, (t) => ({ ...t, done: true }));
      } catch (e) {
        if (ctl.signal.aborted) {
          patchTurn(asstId, (t) => ({ ...t, done: true }));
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
        setRunning(false);
        abort.current = null;
        void refreshSummaries();
      }
    },
    [datasetId, running, threadId, patchTurn, commit, refreshSummaries],
  );

  const cancel = useCallback(() => abort.current?.abort(), []);

  const retry = useCallback(() => {
    if (running || !lastText.current) return;
    // drop the failed assistant turn (and its question) so the retry reads as one exchange
    setMessages((ms) => ms.slice(0, Math.max(0, ms.length - 2)));
    void send(lastText.current);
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
        setThreadId(id);
        setMessages(toMessages(t));
        setNotice(null);
        commit((st) => setActive(st, id));
      } catch {
        setNotice("Couldn't open that conversation. Check your connection and try again.");
      }
    },
    [commit],
  );

  const removeConversation = useCallback(
    (id: string) => {
      const wasOpen = histRef.current.active === id;
      commit((st) => removeEntry(st, id));
      if (wasOpen) {
        abort.current?.abort();
        setThreadId(null);
        setMessages([]);
        setRunning(false);
      }
    },
    [commit],
  );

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
  return { datasets, dataset, threadId, messages, running, loadError, notice, conversations, historyReady, openConversation, removeConversation, select, send, cancel, retry, newConversation };
}
