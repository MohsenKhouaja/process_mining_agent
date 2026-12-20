"use client";

import { Menu, Plus } from "lucide-react";
import { companyById } from "@/lib/companies";
import type { ChatState } from "@/lib/useObserveChat";

export function KindChip({ kind, className = "" }: { kind: "real" | "simulated"; className?: string }) {
  const real = kind === "real";
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs ${real ? "bg-foreground text-background" : "bg-secondary text-muted-foreground"} ${className}`}>
      {real ? "real data, anonymised" : "simulated"}
      <span className="sr-only">{real ? " (real, anonymised data)" : " (simulated company)"}</span>
    </span>
  );
}

/** The thin top bar: menu (mobile), where you are (process / company), what kind of data it is. */
export function Header({ chat, onOpenDrawer }: { chat: ChatState; onOpenDrawer: () => void }) {
  const d = chat.dataset;
  const co = companyById(d?.id);
  const started = chat.messages.length > 0;
  return (
    <header className="relative z-10 flex h-14 shrink-0 items-center gap-3 border-b px-4 sm:px-7">
      <button type="button" onClick={onOpenDrawer} aria-label="Companies and conversations" className="grid size-9 shrink-0 place-items-center rounded-[10px] border text-muted-foreground transition-colors hover:bg-card hover:text-foreground lg:hidden">
        <Menu className="size-[1.1rem]" aria-hidden />
      </button>
      {d && (
        <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          {co && (
            <>
              <span className="hidden whitespace-nowrap sm:inline">{co.process}</span>
              <span className="hidden sm:inline" aria-hidden>
                /
              </span>
            </>
          )}
          <b className="truncate font-semibold text-foreground">{d.shortTitle}</b>
        </p>
      )}
      <span className="flex-1" />
      {d && <KindChip kind={d.kind} className="hidden sm:inline-flex" />}
      {started && (
        <button type="button" onClick={chat.newConversation} className="flex h-9 items-center gap-1.5 rounded-full border bg-card px-3 text-sm font-medium transition-colors hover:border-foreground/25">
          <Plus className="size-4" aria-hidden />
          <span className="hidden sm:inline">New conversation</span>
          <span className="sr-only sm:hidden">New conversation</span>
        </button>
      )}
    </header>
  );
}
