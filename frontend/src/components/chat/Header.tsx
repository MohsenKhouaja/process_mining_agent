"use client";

import { Moon, Plus, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import type { ChatState } from "@/lib/useObserveChat";

const subscribeTheme = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
};

function ThemeToggle() {
  const dark = useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  return (
    <button
      type="button"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
      onClick={() => {
        const next = !dark;
        document.documentElement.classList.toggle("dark", next);
        try {
          localStorage.setItem("observe-theme", next ? "dark" : "light");
        } catch {
          /* private mode */
        }
      }}
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

export function Header({ chat }: { chat: ChatState }) {
  const started = chat.messages.length > 0;
  return (
    <header className="flex items-center gap-3 border-b bg-background/80 px-4 py-2.5 backdrop-blur">
      <div className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-md bg-primary font-heading text-sm font-bold text-primary-foreground" aria-hidden>
          O
        </span>
        <span className="font-heading text-[1.05rem] font-semibold tracking-tight">Observe</span>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {chat.datasets.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <span className="hidden text-muted-foreground sm:inline">Company</span>
            <select
              aria-label="Dataset"
              className="max-w-[46vw] rounded-lg border bg-card px-2.5 py-1.5 text-sm shadow-xs focus-visible:outline-2 sm:max-w-none"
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
          </label>
        )}
        {started && (
          <button type="button" onClick={chat.newConversation} className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm hover:bg-muted">
            <Plus className="size-4" aria-hidden />
            <span className="hidden sm:inline">New conversation</span>
            <span className="sr-only sm:hidden">New conversation</span>
          </button>
        )}
        <ThemeToggle />
      </div>
    </header>
  );
}
