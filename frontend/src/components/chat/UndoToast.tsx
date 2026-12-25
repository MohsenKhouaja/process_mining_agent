"use client";

import { useEffect } from "react";
import type { ChatState } from "@/lib/useObserveChat";

const SHOW_MS = 6000;

/** "Removed · Undo" for a few seconds after a conversation is taken off this device. */
export function UndoToast({ chat }: { chat: ChatState }) {
  const { removed, dismissRemoved } = chat;
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(dismissRemoved, SHOW_MS);
    return () => clearTimeout(t);
  }, [removed, dismissRemoved]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[7.5rem] z-50 flex justify-center px-4 sm:bottom-28">
      {removed && (
        <div className="cut-6 pointer-events-auto flex min-w-0 max-w-md items-center gap-3 bg-foreground py-2 pl-5 pr-2 text-sm text-background">
          <span className="min-w-0 truncate">Removed {removed.title ? `“${removed.title}”` : "the conversation"} from this device</span>
          <button type="button" onClick={chat.undoRemove} className="cut-4 shrink-0 bg-background/15 px-4 py-1.5 font-[560] transition-colors [--focus:#e3bfa6] hover:bg-background/25">
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
