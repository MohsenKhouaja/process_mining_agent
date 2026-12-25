"use client";

import { Plus } from "lucide-react";
import { companyById } from "@/lib/companies";
import type { ChatState } from "@/lib/useObserveChat";
import { cn } from "@/lib/utils";

/** The caller may pass its own display class (e.g. `hidden sm:inline-flex`); tailwind-merge lets it win. */
export function KindChip({ kind, className = "" }: { kind: "real" | "simulated"; className?: string }) {
  return <span className={cn("cut-3 label inline-flex items-center whitespace-nowrap bg-secondary px-3 py-1.5 text-quiet", className)}>{kind === "real" ? "Real, anonymised data" : "Simulated company"}</span>;
}

/** The thin top bar: the company list (small screens), where you are (process / company), what kind of data it is. */
export function Header({ chat, onOpenDrawer }: { chat: ChatState; onOpenDrawer: () => void }) {
  const d = chat.dataset;
  const co = companyById(d?.id);
  const started = chat.messages.length > 0;
  return (
    <header className="relative z-10 flex h-[62px] shrink-0 items-center gap-3 px-4 sm:px-7">
      <button type="button" onClick={onOpenDrawer} aria-label="Companies and conversations" className="cut-6 h-[42px] shrink-0 bg-secondary px-[17px] text-[15px] font-[540] transition-colors hover:bg-accent lg:hidden">
        Companies
      </button>
      {d && (
        <p className="flex min-w-0 items-center gap-2 text-muted-foreground">
          {co && (
            <>
              <span className="hidden whitespace-nowrap sm:inline">{co.process}</span>
              <span className="hidden sm:inline" aria-hidden>
                /
              </span>
            </>
          )}
          <b className="truncate font-[560] text-foreground">{d.shortTitle}</b>
        </p>
      )}
      <span className="flex-1" />
      {d && <KindChip kind={d.kind} className="hidden md:inline-flex" />}
      {started && (
        <button type="button" onClick={chat.newConversation} className="cut-6 flex h-[42px] shrink-0 items-center gap-1.5 bg-card px-4 text-[15px] font-[540] transition-colors hover:bg-accent lg:hidden">
          <Plus className="size-4" aria-hidden />
          <span aria-hidden>New</span>
          <span className="sr-only">New conversation</span>
        </button>
      )}
    </header>
  );
}
