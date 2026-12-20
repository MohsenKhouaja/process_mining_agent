"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Wordmark } from "@/components/brand/Logo";
import { companyById } from "@/lib/companies";
import { relativeTime } from "@/lib/history";
import type { ChatState, Conversation } from "@/lib/useObserveChat";
import type { Dataset } from "@/lib/wire/schema";

const REMOVE_HELP = "Remove from this device. The copy on the server is not deleted.";
const initials = (s: string) =>
  s
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Real data first, then the backend's order. */
export const byKind = (ds: Dataset[]) => [...ds].sort((a, b) => Number(b.kind === "real") - Number(a.kind === "real"));

export function CompanyAvatar({ d, className = "size-7 rounded-[9px] text-[11px]" }: { d: Pick<Dataset, "shortTitle" | "kind">; className?: string }) {
  return (
    <span data-kind={d.kind} className={`avatar-bloom grid shrink-0 place-items-center font-mono font-semibold ${className}`} aria-hidden>
      {initials(d.shortTitle)}
    </span>
  );
}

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
        className={`grid w-full grid-cols-[28px_1fr] items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left transition-colors ${on ? "bg-card shadow-[0_1px_3px_rgb(34_27_29/0.1)]" : "hover:bg-card/70"}`}
      >
        <CompanyAvatar d={d} />
        <span className="min-w-0">
          <b className="block truncate text-sm font-[550]">{d.shortTitle}</b>
          <small className="block truncate text-xs text-muted-foreground">
            {co?.process ?? ""}
            {co ? " · " : ""}
            {d.kind === "real" ? "real data" : "simulated"}
          </small>
        </span>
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
        className={`block w-full rounded-[14px] py-2 pl-3 pr-9 text-left transition-colors ${c.active ? "bg-card shadow-[0_1px_3px_rgb(34_27_29/0.1)]" : "hover:bg-card/70"}`}
      >
        <span className="line-clamp-2 text-[0.84rem] font-medium leading-snug">{c.title ?? "Conversation"}</span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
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
        className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:bg-background hover:text-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <X className="size-4" aria-hidden />
      </button>
    </li>
  );
}

const LABEL = "px-5 pb-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground";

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
          onClick={() => {
            chat.newConversation();
            onPick();
          }}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-full border bg-card text-sm font-semibold transition-colors hover:border-foreground/25"
        >
          <Plus className="size-4" aria-hidden /> New conversation
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        <h2 className={LABEL}>Companies</h2>
        <nav aria-label="Companies" className="px-2.5">
          {chat.datasets.length === 0 ? (
            <p className="px-2.5 py-2 text-sm text-muted-foreground">Loading…</p>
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
            <p className="px-2.5 py-1 text-sm text-muted-foreground">{chat.historyReady ? "Your conversations will show up here." : "Loading…"}</p>
          ) : (
            <ul className="space-y-0.5">
              {chat.conversations.map((c) => (
                <ConversationItem key={c.threadId} c={c} chat={chat} onPick={onPick} />
              ))}
            </ul>
          )}
        </nav>
      </div>
      <p className="border-t px-5 py-4 text-xs leading-relaxed text-muted-foreground">Each conversation is about one company. Picking another starts a new one. This list is kept on this device.</p>
    </div>
  );
}

/** Desktop: a fixed column. Hidden below lg, where the drawer is used instead. */
export function Rail({ chat }: { chat: ChatState }) {
  return (
    <aside id="rail" aria-label="Companies and conversations" className="hidden min-h-0 w-[272px] shrink-0 flex-col border-r bg-sidebar lg:flex">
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
      className="m-0 mr-auto h-dvh max-h-none w-[min(86vw,20rem)] max-w-none overflow-hidden border-r bg-sidebar p-0 text-foreground backdrop:bg-[rgb(34_27_29/0.35)] lg:hidden"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-5 pb-3 pt-4">
          <Wordmark />
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <RailContent chat={chat} onPick={onClose} brand={false} />
      </div>
    </dialog>
  );
}
