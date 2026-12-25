"use client";

import { ComposerPrimitive, useAui } from "@assistant-ui/react";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatState } from "@/lib/useObserveChat";

/** True on wide screens; false on the server and on phones, so the short copy is the default. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = matchMedia("(min-width: 640px)");
    const on = () => setWide(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

export function Composer({ chat }: { chat: ChatState }) {
  const wide = useWide();
  const input = useRef<HTMLTextAreaElement>(null);
  // Focus the box only with a mouse or trackpad: on a phone it would raise the keyboard over the briefing.
  useEffect(() => {
    if (matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, []);
  // a question handed over by a link (/app?q=…) waits in the box, ready to send or edit
  const aui = useAui();
  const { draft, clearDraft } = chat;
  useEffect(() => {
    if (!draft) return;
    aui.composer().setText(draft);
    clearDraft();
    input.current?.focus({ preventScroll: true });
  }, [draft, clearDraft, aui]);
  const placeholder = wide && chat.dataset ? `Ask about the ${chat.dataset.shortTitle.toLowerCase()}…` : "Ask a question…";
  return (
    <div className="mx-auto w-full max-w-[840px]">
      <ComposerPrimitive.Root className="cut-8 flex items-end gap-2.5 bg-card py-2.5 pl-6 pr-2.5 focus-within:shadow-[inset_0_-3px_var(--ring)]">
        <ComposerPrimitive.Input
          ref={input}
          rows={1}
          aria-label="Ask a question about this company's process"
          placeholder={placeholder}
          className="max-h-36 min-h-[45px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[17px] leading-[1.45] tracking-[-0.012em] outline-none placeholder:text-muted-foreground"
        />
        {chat.running ? (
          <ComposerPrimitive.Cancel className="cut-6 grid size-[45px] shrink-0 place-items-center bg-primary text-primary-foreground transition-colors hover:bg-[var(--deep-2)]" aria-label="Stop answering">
            <span className="size-3 bg-current" aria-hidden />
          </ComposerPrimitive.Cancel>
        ) : (
          <ComposerPrimitive.Send className="cut-6 grid size-[45px] shrink-0 place-items-center bg-primary text-primary-foreground transition-colors hover:bg-[var(--deep-2)] disabled:bg-secondary disabled:text-muted-foreground" aria-label="Send">
            <ArrowUp className="size-[1.1rem]" aria-hidden />
          </ComposerPrimitive.Send>
        )}
      </ComposerPrimitive.Root>
      <p className="mt-2 truncate px-1 text-center text-[13px] text-muted-foreground sm:whitespace-normal">
        {wide ? "Answers are worked out from this company’s own records. They can be wrong, so check the steps shown with each answer." : "Worked out from the company’s records. Can be wrong."}
      </p>
    </div>
  );
}
