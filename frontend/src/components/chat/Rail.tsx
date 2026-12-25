"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Wordmark } from "@/components/brand/Logo";
import { companyById } from "@/lib/companies";
import { relativeTime } from "@/lib/history";
import type { ChatState, Conversation } from "@/lib/useObserveChat";
import type { Dataset } from "@/lib/wire/schema";
import { UndoToast } from "./UndoToast";

const REMOVE_HELP = "Remove from this device. The copy on the server is not deleted.";
/** Real data first, then the backend's order. */
export const byKind = (ds: Dataset[]) => [...ds].sort((a, b) => Number(b.kind === "real") - Number(a.kind === "real"));

const ROW = "cut-4 block w-full py-[9px] text-left leading-[1.35] transition-colors";

function CompanyItem({ d, chat, onPick }: { d: Dataset; chat: ChatState; onPick: () => void }) {
  const on = chat.dataset?.id === d.id;
  const co = companyById(d.id);
  return (
    <li>
      <button
        type="button"
        aria-current={on ? "true" : undefined}
        onClick={() => {
          chat.select(d.id);
          onPick();
        }}
        className={`${ROW} px-3.5 ${on ? "bg-card" : "hover:bg-card/50"}`}
      >
        <b className="block truncate text-[15px] font-[560] tracking-[-0.012em]">{d.shortTitle}</b>
        <small className="block truncate text-sm text-muted-foreground">
          {co ? `${co.process}, ` : ""}
          {d.kind === "real" ? "real data" : "simulated"}
        </small>
      </button>
    </li>
  );
}

function ConversationItem({ c, chat, onPick }: { c: Conversation; chat: ChatState; onPick: () => void }) {
  const ds = chat.datasets.find((d) => d.id === c.datasetId);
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
        className={`${ROW} pl-3.5 pr-10 ${c.active ? "bg-card" : "hover:bg-card/50"}`}
      >
        <span className="line-clamp-2 text-[15px] font-[560] leading-snug tracking-[-0.012em]">{c.title ?? "Conversation"}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <span className="truncate">{ds?.shortTitle ?? c.datasetId}</span>
          <span className="sr-only">{ds?.kind === "real" ? "(real, anonymised data)" : "(simulated company)"}</span>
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
        className="cut-3 absolute right-2 top-2 grid size-7 place-items-center text-muted-foreground opacity-0 transition-opacity hover:bg-secondary hover:text-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:size-9 [@media(hover:none)]:opacity-100"
      >
        <X className="size-4" aria-hidden />
      </button>
    </li>
  );
}

const LABEL = "label px-6 pb-2 tracking-[0.05em] text-muted-foreground";

/** The rail: brand, new conversation, the companies (picking one starts a new thread), then this device's conversations. */
export function RailContent({ chat, onPick = () => {}, brand = true }: { chat: ChatState; onPick?: () => void; brand?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {brand && (
        <div className="px-5 pb-4 pt-5">
          <Wordmark />
        </div>
      )}
      <div className="px-3.5 pb-4">
        <button
          type="button"
          // nothing to start over from: no company yet, or the open page is already a fresh briefing
          disabled={!chat.dataset || chat.messages.length === 0}
          title={chat.dataset && chat.messages.length === 0 ? "You're already in a new conversation" : undefined}
          onClick={() => {
            chat.newConversation();
            onPick();
          }}
          className="cut-8 flex h-12 w-full items-center justify-center gap-2 bg-card font-[560] tracking-[-0.012em] transition-colors hover:bg-accent disabled:cursor-default disabled:bg-card/50 disabled:text-muted-foreground"
        >
          <Plus className="size-4" aria-hidden /> New conversation
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        <h2 className={LABEL}>Companies</h2>
        <nav aria-label="Companies" className="px-2.5">
          {chat.loadError ? (
            <div className="px-3.5 py-2 text-sm text-muted-foreground">
              <p>Couldn&apos;t load the companies.</p>
              <button type="button" onClick={() => location.reload()} className="cut-6 mt-2 inline-flex h-9 items-center bg-card px-4 text-sm font-[540] text-foreground transition-colors hover:bg-accent">
                Try again
              </button>
            </div>
          ) : chat.datasets.length === 0 ? (
            <p className="px-3.5 py-2 text-sm text-muted-foreground">Loading…</p>
          ) : (
            <ul className="space-y-0.5">
              {byKind(chat.datasets).map((d) => (
                <CompanyItem key={d.id} d={d} chat={chat} onPick={onPick} />
              ))}
            </ul>
          )}
        </nav>
        <h2 className={`${LABEL} mt-6`}>Conversations</h2>
        <nav aria-label="Conversations" className="px-2.5">
          {chat.conversations.length === 0 ? (
            <p className="px-3.5 py-1 text-sm text-muted-foreground">{chat.historyReady || chat.loadError ? "Your conversations will show up here." : "Loading…"}</p>
          ) : (
            <ul className="space-y-0.5">
              {chat.conversations.map((c) => (
                <ConversationItem key={c.threadId} c={c} chat={chat} onPick={onPick} />
              ))}
            </ul>
          )}
        </nav>
      </div>
      <p className="px-6 pb-4 pt-3 text-[13px] leading-normal text-quiet">Each conversation is about one company. Picking another starts a new one. This list is kept on this device.</p>
    </div>
  );
}

/** Desktop: a fixed column. Hidden below lg, where the drawer is used instead. */
export function Rail({ chat }: { chat: ChatState }) {
  return (
    <aside id="rail" aria-label="Companies and conversations" className="hidden min-h-0 w-[296px] shrink-0 flex-col bg-sidebar lg:flex">
      <RailContent chat={chat} />
    </aside>
  );
}

/** Mobile: a modal sheet on a native <dialog>, so focus is trapped and Escape closes it. */
export function RailDrawer({ chat, open, onClose }: { chat: ChatState; open: boolean; onClose: () => void }) {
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
      aria-label="Companies and conversations"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mr-auto h-dvh max-h-none w-[min(86vw,20rem)] max-w-none overflow-hidden bg-sidebar p-0 text-foreground backdrop:bg-[#1f2a3266] lg:hidden"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-5 pb-3 pt-4">
          <Wordmark />
          <button type="button" onClick={onClose} aria-label="Close" className="cut-4 grid size-10 place-items-center text-muted-foreground hover:bg-card hover:text-foreground">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <RailContent chat={chat} onPick={onClose} brand={false} />
      </div>
      {open && <UndoToast chat={chat} />}
    </dialog>
  );
}
