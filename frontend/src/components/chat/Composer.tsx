"use client";

import { ComposerPrimitive } from "@assistant-ui/react";
import { ArrowUp, Square } from "lucide-react";
import type { ChatState } from "@/lib/useObserveChat";

export function Composer({ chat }: { chat: ChatState }) {
  return (
    <ComposerPrimitive.Root className="mx-auto flex w-full max-w-3xl items-end gap-2 rounded-2xl border bg-card p-2 shadow-sm focus-within:ring-2 focus-within:ring-ring/50">
      <ComposerPrimitive.Input
        rows={1}
        autoFocus
        aria-label="Ask a question about this company's process"
        placeholder={chat.dataset ? `Ask about ${chat.dataset.shortTitle}…` : "Ask a question…"}
        className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-[0.95rem] outline-none placeholder:text-muted-foreground"
      />
      {chat.running ? (
        <ComposerPrimitive.Cancel className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary hover:bg-muted" aria-label="Stop answering">
          <Square className="size-4 fill-current" aria-hidden />
        </ComposerPrimitive.Cancel>
      ) : (
        <ComposerPrimitive.Send className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground transition-opacity disabled:opacity-40" aria-label="Send">
          <ArrowUp className="size-5" aria-hidden />
        </ComposerPrimitive.Send>
      )}
    </ComposerPrimitive.Root>
  );
}
