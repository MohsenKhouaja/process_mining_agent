"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { relativeTime } from "@/lib/history";
import type { ChatState, Conversation } from "@/lib/useObserveChat";

const REMOVE_HELP = "Remove from this device. The copy on the server is not deleted.";

function Item({ c, chat, onPick }: { c: Conversation; chat: ChatState; onPick: () => void }) {
  const ds = chat.datasets.find((d) => d.id === c.datasetId);
  const real = ds?.kind === "real";
  const when = relativeTime(c.updatedAt);
  return (
    <li className="group relative">
      <button
        type="button"
        aria-current={c.active ? "true" : undefined}
        onClick={() => {
          void chat.openConversation(c.threadId);
          onPick();
        }}
        className={`block w-full rounded-md border-l-2 py-2.5 pl-3 pr-10 text-left transition-colors ${c.active ? "border-l-signal bg-accent" : "border-l-transparent hover:bg-muted"}`}
      >
        <span className="line-clamp-2 text-[0.875rem] font-medium leading-snug">{c.title ?? "Conversation"}</span>
        <span className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <i className={`size-1.5 shrink-0 rounded-full ${real ? "bg-chart-1" : "bg-muted-foreground/60"}`} aria-hidden />
          <span className="truncate">{ds?.shortTitle ?? c.datasetId}</span>
          <span className={`eyebrow shrink-0 ${real ? "text-foreground" : ""}`}>{real ? "Real" : "Sim"}</span>
          <span className="sr-only">{real ? "(real, anonymised data)" : "(simulated company)"}</span>
          {when && (
            <>
              <span aria-hidden>·</span>
              <span className="shrink-0">{when}</span>
            </>
          )}
        </span>
      </button>
      <button
        type="button"
        aria-label={`Remove from this device: ${c.title ?? "conversation"}`}
        title={REMOVE_HELP}
        onClick={() => chat.removeConversation(c.threadId)}
        className="absolute right-1.5 top-2 grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-background hover:text-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <X className="size-4" aria-hidden />
      </button>
    </li>
  );
}

export function HistoryList({ chat, onPick = () => {} }: { chat: ChatState; onPick?: () => void }) {
  const empty = chat.conversations.length === 0;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pb-2 pt-3">
        <button
          type="button"
          onClick={() => {
            chat.newConversation();
            onPick();
          }}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-primary text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden /> New conversation
        </button>
      </div>
      <h2 className="eyebrow px-4 pb-1 pt-3 text-muted-foreground">Conversations</h2>
      <nav aria-label="Conversations" className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {empty ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">{chat.historyReady ? "Your conversations will show up here." : "Loading…"}</p>
        ) : (
          <ul className="space-y-0.5">
            {chat.conversations.map((c) => (
              <Item key={c.threadId} c={c} chat={chat} onPick={onPick} />
            ))}
          </ul>
        )}
      </nav>
      <p className="border-t px-4 py-3 text-xs leading-relaxed text-muted-foreground">This list is kept on this device. Removing a conversation here does not delete it from the server.</p>
    </div>
  );
}

/** Desktop: a fixed column. Hidden below lg, where the drawer is used instead. */
export function HistorySidebar({ chat }: { chat: ChatState }) {
  return (
    <aside id="history-sidebar" aria-label="Conversation history" className="hidden w-72 shrink-0 flex-col border-r bg-sidebar lg:flex">
      <HistoryList chat={chat} />
    </aside>
  );
}

/** Mobile: a modal sheet on a native <dialog>, so focus is trapped and Escape closes it. */
export function HistoryDrawer({ chat, open, onClose }: { chat: ChatState; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label="Conversation history"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mr-auto h-dvh max-h-none w-[min(88vw,22rem)] max-w-none overflow-hidden border-r bg-sidebar p-0 text-foreground backdrop:bg-black/45 lg:hidden"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-14 shrink-0 items-center justify-between border-b px-4">
          <span className="font-heading text-lg font-semibold">History</span>
          <button type="button" onClick={onClose} aria-label="Close history" className="grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <HistoryList chat={chat} onPick={onClose} />
      </div>
    </dialog>
  );
}
