"use client";

import { ChevronsUpDown, History, PanelLeft, Plus } from "lucide-react";
import { Wordmark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/brand/ThemeToggle";
import type { ChatState } from "@/lib/useObserveChat";

export function KindPill({ kind, className = "" }: { kind: "real" | "simulated"; className?: string }) {
  const real = kind === "real";
  return (
    <span className={`eyebrow inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${real ? "border-chart-1/40 bg-chart-1/10 text-foreground" : "border-border bg-muted text-muted-foreground"} ${className}`}>
      <i className={`size-1.5 rounded-full ${real ? "bg-chart-1" : "bg-muted-foreground/70"}`} aria-hidden />
      {real ? "Real, anonymised" : "Simulated"}
    </span>
  );
}

export function Header({ chat, sidebarOpen, onToggleSidebar, onOpenDrawer }: { chat: ChatState; sidebarOpen: boolean; onToggleSidebar: () => void; onOpenDrawer: () => void }) {
  const started = chat.messages.length > 0;
  return (
    <header className="relative z-10 shrink-0 border-b bg-background/90 backdrop-blur">
      <div className="flex h-14 items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <button type="button" onClick={onOpenDrawer} aria-label="Conversation history" className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden">
          <History className="size-[1.15rem]" aria-hidden />
        </button>
        <button type="button" onClick={onToggleSidebar} aria-expanded={sidebarOpen} aria-controls="history-sidebar" aria-label={sidebarOpen ? "Hide conversation history" : "Show conversation history"} className="hidden size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:grid">
          <PanelLeft className="size-[1.15rem]" aria-hidden />
        </button>
        <Wordmark collapse />
        {chat.datasets.length > 0 && (
          <>
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
            <label className="relative min-w-0">
              <span className="sr-only">Company</span>
              <select
                aria-label="Company"
                className="h-9 w-full max-w-[44vw] cursor-pointer appearance-none truncate rounded-md border bg-card py-0 pl-3 pr-8 text-sm font-medium shadow-xs transition-colors hover:bg-muted sm:max-w-none"
                value={chat.dataset?.id ?? ""}
                onChange={(e) => chat.select(e.target.value)}
              >
                {chat.datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.shortTitle}
                    {d.kind === "real" ? " (real data)" : ""}
                  </option>
                ))}
              </select>
              <ChevronsUpDown className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            </label>
            {chat.dataset && (
              <span className="hidden md:block">
                <KindPill kind={chat.dataset.kind} />
              </span>
            )}
          </>
        )}
        <div className="ml-auto flex items-center gap-1">
          {started && (
            <button type="button" onClick={chat.newConversation} className="flex h-9 items-center gap-1.5 rounded-md border bg-card px-2.5 text-sm font-medium shadow-xs transition-colors hover:bg-muted">
              <Plus className="size-4" aria-hidden />
              <span className="hidden sm:inline">New conversation</span>
              <span className="sr-only sm:hidden">New conversation</span>
            </button>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
