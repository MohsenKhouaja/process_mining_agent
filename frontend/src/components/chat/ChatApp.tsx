"use client";

import { WifiOff } from "lucide-react";
import { useMemo, useState } from "react";
import { AssistantRuntimeProvider, useExternalStoreRuntime, type AppendMessage, type ThreadMessageLike } from "@assistant-ui/react";
import { useObserveChat, type UiMessage } from "@/lib/useObserveChat";
import type { AssistantTurn } from "@/lib/wire/reducer";
import { CurrentTurnContext, RetryContext, RunningContext, ThreadIdContext, TurnsContext } from "./context";
import { Briefing } from "./Briefing";
import { Header } from "./Header";
import { Rail, RailDrawer } from "./Rail";
import { Thread } from "./Thread";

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
  const [drawerOpen, setDrawerOpen] = useState(false);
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
              <div className="flex h-full">
                <Rail chat={chat} />
                <RailDrawer chat={chat} open={drawerOpen} onClose={() => setDrawerOpen(false)} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <Header chat={chat} onOpenDrawer={() => setDrawerOpen(true)} />
                  {chat.notice && (
                    <p role="status" className="border-b bg-signal-soft px-4 py-2 text-center text-sm text-foreground">
                      {chat.notice}
                    </p>
                  )}
                  {chat.loadError ? (
                    <div className="mx-auto mt-20 flex w-full max-w-md flex-col items-start px-6">
                      <span className="grid size-10 place-items-center rounded-xl bg-destructive/10 text-destructive">
                        <WifiOff className="size-5" aria-hidden />
                      </span>
                      <h1 className="disp mt-4 text-3xl">Can&apos;t reach the analysis server</h1>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{chat.loadError} The demo may be restarting. Try again in a moment.</p>
                      <button type="button" className="mt-5 inline-flex h-10 items-center rounded-full bg-foreground px-5 text-sm font-semibold text-background hover:opacity-90" onClick={() => location.reload()}>
                        Try again
                      </button>
                    </div>
                  ) : chat.messages.length === 0 ? (
                    <Briefing chat={chat} />
                  ) : (
                    <Thread chat={chat} />
                  )}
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
