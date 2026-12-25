"use client";

import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { loadCharts } from "@/components/viz/LazyChart";
import { LoadGuard } from "@/components/LoadGuard";
import { useObserveChat } from "@/lib/useObserveChat";
import type { AssistantTurn } from "@/lib/wire/reducer";
import { CurrentTurnContext, RetryContext, RunningContext, ThreadIdContext, TurnsContext } from "./context";
import { Briefing } from "./Briefing";
import { Header } from "./Header";
import { Rail, RailDrawer } from "./Rail";
import { Opening } from "./Opening";
import { Trouble } from "./Trouble";
import { UndoToast } from "./UndoToast";

/** The conversation view and its libraries are heavy, and a first visit opens on the company page: they load after it. */
const loadConversation = () => import("./Conversation");
const Conversation = lazy(loadConversation);

export function ChatApp() {
  const chat = useObserveChat();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const turns = useMemo(() => {
    const r: Record<string, AssistantTurn> = {};
    for (const m of chat.messages) if (m.role === "assistant") r[m.id] = m.turn;
    return r;
  }, [chat.messages]);

  // once the company page is up, fetch the rest in the background so the first question opens at once
  const ready = !!chat.dataset;
  useEffect(() => {
    if (!ready) return;
    const go = () => void loadConversation().then(loadCharts).catch(() => {}); // a failure shows up, with a way out, where it is needed
    if (!("requestIdleCallback" in window)) {
      const t = setTimeout(go, 300);
      return () => clearTimeout(t);
    }
    const id = requestIdleCallback(go, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  }, [ready]);

  const last = chat.messages[chat.messages.length - 1];
  const canRetry = !chat.running && last?.role === "assistant" && (!!last.turn.error || !!last.turn.stopped);

  return (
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
                    <p role="status" className="bg-signal-soft px-4 py-2 text-center text-sm text-foreground">
                      {chat.notice}
                    </p>
                  )}
                  {chat.loadError ? (
                    <Trouble title="Can&apos;t reach the analysis server" text={`${chat.loadError} The demo may be restarting; try again in a moment.`} />
                  ) : chat.messages.length === 0 ? (
                    <Briefing chat={chat} />
                  ) : (
                    <LoadGuard fallback={<Trouble title="This page didn&apos;t load fully" text="The connection may have dropped. Your question is kept; load the page again to see the answer." />}>
                      <Suspense fallback={<Opening chat={chat} />}>
                        <Conversation chat={chat} />
                      </Suspense>
                    </LoadGuard>
                  )}
                </div>
                {/* the open drawer covers the page, so it shows its own */}
                {!drawerOpen && <UndoToast chat={chat} />}
              </div>
            </CurrentTurnContext.Provider>
          </RetryContext.Provider>
          </RunningContext.Provider>
        </ThreadIdContext.Provider>
      </TurnsContext.Provider>
  );
}
