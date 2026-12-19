"use client";

import { ComposerPrimitive } from "@assistant-ui/react";
import { ArrowUp, Square } from "lucide-react";
import type { ChatState } from "@/lib/useObserveChat";

export function Composer({ chat }: { chat: ChatState }) {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <ComposerPrimitive.Root className="flex items-end gap-2 rounded-xl border bg-card p-1.5 shadow-sm transition-shadow focus-within:border-ring/60 focus-within:shadow-md focus-within:ring-3 focus-within:ring-ring/20">
        <ComposerPrimitive.Input
          rows={1}
          autoFocus
          aria-label="Ask a question about this company's process"
          placeholder={chat.dataset ? `Ask about ${chat.dataset.shortTitle}…` : "Ask a question…"}
          className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-muted-foreground/80 sm:text-[0.95rem]"
        />
        {chat.running ? (
          <ComposerPrimitive.Cancel className="grid size-10 shrink-0 place-items-center rounded-lg border bg-secondary transition-colors hover:bg-muted" aria-label="Stop answering">
            <Square className="size-3.5 fill-current" aria-hidden />
          </ComposerPrimitive.Cancel>
        ) : (
          <ComposerPrimitive.Send className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-30" aria-label="Send">
            <ArrowUp className="size-[1.1rem]" aria-hidden />
          </ComposerPrimitive.Send>
        )}
      </ComposerPrimitive.Root>
      <p className="mt-2 px-1 text-center text-xs text-muted-foreground">An AI model writes the queries and can be wrong. Expand a query step to check it.</p>
    </div>
  );
}
