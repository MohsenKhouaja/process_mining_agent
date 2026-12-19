"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createThread, fetchDatasets, fetchThread, openChat } from "./api";
import { SseParser } from "./wire/sse";
import { applyEvent, newTurn, turnFromStored, type AssistantTurn, type WireEvent } from "./wire/reducer";
import type { Dataset } from "./wire/schema";

export type UiMessage = { id: string; role: "user"; text: string } | { id: string; role: "assistant"; turn: AssistantTurn };

const STORE_KEY = "observe-thread";
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

export type ChatState = {
  datasets: Dataset[];
  dataset: Dataset | null;
  threadId: string | null;
  messages: UiMessage[];
  running: boolean;
  loadError: string | null;
  notice: string | null;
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
  const abort = useRef<AbortController | null>(null);
  const lastText = useRef<string>("");

  // Boot: dataset registry, then restore the last conversation if the server still has it.
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const reg = await fetchDatasets();
        if (dead) return;
        setDatasets(reg.datasets);
        let chosen = reg.defaultId;
        try {
          const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as { threadId: string; datasetId: string } | null;
          if (saved && reg.datasets.some((d) => d.id === saved.datasetId)) {
            const t = await fetchThread(saved.threadId);
            if (t && !dead) {
              chosen = t.datasetId;
              setThreadId(saved.threadId);
              setMessages(t.messages.map((m) => (m.role === "user" ? { id: m.id, role: "user" as const, text: m.parts.map((p) => (p.type === "text" ? p.text : "")).join("") } : { id: m.id, role: "assistant" as const, turn: turnFromStored(m) })));
            }
          }
        } catch {
          /* a stale or unreadable saved thread just starts fresh */
        }
        if (!dead) setDatasetId(chosen);
      } catch (e) {
        if (!dead) setLoadError(e instanceof Error ? e.message : "Could not reach the server.");
      }
    })();
    return () => {
      dead = true;
    };
  }, []);

  const reset = useCallback((id: string) => {
    abort.current?.abort();
    setDatasetId(id);
    setThreadId(null);
    setMessages([]);
    setRunning(false);
    setNotice(null);
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      /* private mode */
    }
  }, []);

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
          try {
            localStorage.setItem(STORE_KEY, JSON.stringify({ threadId: tid, datasetId }));
          } catch {
            /* private mode */
          }
        }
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
      }
    },
    [datasetId, running, threadId, patchTurn],
  );

  const cancel = useCallback(() => abort.current?.abort(), []);

  const retry = useCallback(() => {
    if (running || !lastText.current) return;
    // drop the failed assistant turn (and its question) so the retry reads as one exchange
    setMessages((ms) => ms.slice(0, Math.max(0, ms.length - 2)));
    void send(lastText.current);
  }, [running, send]);

  const dataset = datasets.find((d) => d.id === datasetId) ?? null;
  return { datasets, dataset, threadId, messages, running, loadError, notice, select, send, cancel, retry, newConversation };
}
