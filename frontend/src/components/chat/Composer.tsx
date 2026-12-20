"use client";

import { ComposerPrimitive } from "@assistant-ui/react";
import { ArrowUp, Square } from "lucide-react";
import type { ChatState } from "@/lib/useObserveChat";

export function Composer({ chat }: { chat: ChatState }) {
  return (
    <div className="mx-auto w-full max-w-[764px]">
      <ComposerPrimitive.Root className="flex items-end gap-2.5 rounded-[26px] border bg-card py-2.5 pl-5 pr-2.5 shadow-[0_24px_60px_-30px_rgb(59_31_38/0.45)] transition-colors focus-within:border-signal/55">
        <ComposerPrimitive.Input
          rows={1}
          autoFocus
          aria-label="Ask a question about this company's process"
          placeholder={chat.dataset ? `Ask about the ${chat.dataset.shortTitle.toLowerCase()}…` : "Ask a question…"}
          className="max-h-36 min-h-10 flex-1 resize-none bg-transparent py-2 text-base leading-[1.45] outline-none placeholder:text-muted-foreground"
        />
        {chat.running ? (
          <ComposerPrimitive.Cancel className="grid size-10 shrink-0 place-items-center rounded-full border bg-secondary transition-colors hover:bg-muted" aria-label="Stop answering">
            <Square className="size-3.5 fill-current" aria-hidden />
          </ComposerPrimitive.Cancel>
        ) : (
          <ComposerPrimitive.Send className="grid size-10 shrink-0 place-items-center rounded-full bg-foreground text-background transition-[transform,opacity] hover:scale-105 disabled:scale-100 disabled:opacity-35" aria-label="Send">
            <ArrowUp className="size-[1.1rem]" aria-hidden />
          </ComposerPrimitive.Send>
        )}
      </ComposerPrimitive.Root>
      <p className="mt-2 px-1 text-center text-xs text-muted-foreground">Answers come from SQL and process mining on the company&apos;s own event log. The AI can be wrong: open a step to check its query.</p>
    </div>
  );
}
