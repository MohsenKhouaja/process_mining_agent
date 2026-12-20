"use client";

import { WifiOff } from "lucide-react";
import { useMemo, useState } from "react";
import { AssistantRuntimeProvider, useExternalStoreRuntime, type AppendMessage, type ThreadMessageLike } from "@assistant-ui/react";
import { useObserveChat, type UiMessage } from "@/lib/useObserveChat";
import type { AssistantTurn } from "@/lib/wire/reducer";
import { CurrentTurnContext, RetryContext, RunningContext, ThreadIdContext, TurnsContext } from "./context";
import { Header } from "./Header";
import { HistoryDrawer, HistorySidebar } from "./HistoryPanel";
import { Thread } from "./Thread";
import { Welcome } from "./Welcome";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export function convert(m: UiMessage): ThreadMessageLike {
  if (m.role === "user") return { id: m.id, role: "user", content: [{ type: "text", text: m.text }] };
  const t = m.turn;
  const content: Exclude<ThreadMessageLike["content"], string>[number][] = [];
  for (const p of t.parts) {
    if (p.type === "text") content.push({ type: "text", text: p.text });
    else
      content.push({
        type: "tool-call",
        toolCallId: p.toolCallId,
        toolName: p.toolName,
        args: ((p.input ?? {}) as Record<string, Json>) ?? {},
        result: p.state === "output-available" ? (p.output ?? {}) : p.state === "output-error" ? { error: p.errorText ?? "failed" } : undefined,
        isError: p.state === "output-error",
      });
  }
  return { id: m.id, role: "assistant", content, status: t.done ? { type: "complete", reason: "stop" } : { type: "running" } };
}

const textOf = (a: AppendMessage) => a.content.map((p) => (p.type === "text" ? p.text : "")).join("");

export function ChatApp() {
  const chat = useObserveChat();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const toggleSidebar = () => setSidebarOpen((o) => !o);
  const turns = useMemo(() => {
    const r: Record<string, AssistantTurn> = {};
    for (const m of chat.messages) if (m.role === "assistant") r[m.id] = m.turn;
    return r;
  }, [chat.messages]);

  const runtime = useExternalStoreRuntime<UiMessage>({
    messages: chat.messages,
    isRunning: chat.running,
    convertMessage: convert,
    onNew: async (a) => chat.send(textOf(a)),
    onCancel: async () => chat.cancel(),
  });

  const last = chat.messages[chat.messages.length - 1];
  const canRetry = !chat.running && last?.role === "assistant" && !!last.turn.error;

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <TurnsContext.Provider value={turns}>
        <ThreadIdContext.Provider value={chat.threadId}>
          <RunningContext.Provider value={chat.running}>
          <RetryContext.Provider value={{ retry: chat.retry, canRetry }}>
            <CurrentTurnContext.Provider value={null}>
              <div className="flex h-full flex-col">
                <Header chat={chat} sidebarOpen={sidebarOpen} onToggleSidebar={toggleSidebar} onOpenDrawer={() => setDrawerOpen(true)} />
                <HistoryDrawer chat={chat} open={drawerOpen} onClose={() => setDrawerOpen(false)} />
                <div className="flex min-h-0 flex-1">
                  {sidebarOpen && <HistorySidebar chat={chat} />}
                  <div className="flex min-w-0 flex-1 flex-col">
                    {chat.notice && (
                      <p role="status" className="border-b bg-signal-soft px-4 py-2 text-center text-sm text-foreground">
                        {chat.notice}
                      </p>
                    )}
                    {chat.loadError ? (
                      <div className="mx-auto mt-20 flex w-full max-w-md flex-col items-start px-6">
                        <span className="grid size-10 place-items-center rounded-lg bg-destructive/10 text-destructive">
                          <WifiOff className="size-5" aria-hidden />
                        </span>
                        <h1 className="mt-4 text-2xl font-semibold">Can&apos;t reach the analysis server</h1>
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{chat.loadError} The demo may be restarting. Try again in a moment.</p>
                        <button type="button" className="mt-5 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90" onClick={() => location.reload()}>
                          Try again
                        </button>
                      </div>
                    ) : chat.messages.length === 0 ? (
                      <Welcome chat={chat} />
                    ) : (
                      <Thread chat={chat} />
                    )}
                  </div>
                </div>
              </div>
            </CurrentTurnContext.Provider>
          </RetryContext.Provider>
          </RunningContext.Provider>
        </ThreadIdContext.Provider>
      </TurnsContext.Provider>
    </AssistantRuntimeProvider>
  );
}
