"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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

const BUTTON = "cut-6 grid size-[45px] shrink-0 place-items-center bg-primary text-primary-foreground transition-colors hover:bg-[var(--deep-2)] disabled:bg-secondary disabled:text-muted-foreground";

/** What is typed but not sent. It outlives this box, which is replaced when the first question opens the conversation. */
let unsent = "";

export function Composer({ chat }: { chat: ChatState }) {
  const wide = useWide();
  const input = useRef<HTMLTextAreaElement>(null);
  // Focus the box on arrival and when an answer starts (the question just clicked is gone by then). Only with a mouse or
  // trackpad: on a phone it would raise the keyboard over the page.
  useEffect(() => {
    if (matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, [chat.running]);
  const [text, setText] = useState(() => unsent);
  const write = (v: string) => {
    unsent = v;
    setText(v);
  };
  // the box grows with its text, up to its max height
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  // a question handed over by a link (/app?q=…) waits in the box, ready to send or edit
  const { draft, clearDraft } = chat;
  if (draft && text !== draft) setText(draft);
  useEffect(() => {
    if (!draft) return;
    unsent = draft;
    clearDraft();
    input.current?.focus({ preventScroll: true });
  }, [draft, clearDraft]);
  const empty = !text.trim();
  const submit = () => {
    if (empty || chat.running) return;
    write("");
    void chat.send(text);
  };
  const placeholder = wide && chat.dataset ? `Ask about the ${chat.dataset.shortTitle.toLowerCase()}…` : "Ask a question…";
  return (
    <div className="mx-auto w-full max-w-[840px]">
      <form
        className="cut-8 flex items-end gap-2.5 bg-card py-2.5 pl-6 pr-2.5 focus-within:shadow-[inset_0_-3px_var(--ring)]"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={input}
          rows={1}
          value={text}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return; // Enter picks a word in Japanese, Chinese, Korean…
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            } else if (e.key === "Escape" && chat.running) {
              e.preventDefault();
              chat.cancel();
            }
          }}
          aria-label="Ask a question about this company's process"
          placeholder={placeholder}
          className="max-h-36 min-h-[45px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[17px] leading-[1.45] tracking-[-0.012em] outline-none placeholder:text-muted-foreground"
        />
        {chat.running ? (
          <button key="stop" type="button" onClick={chat.cancel} className={BUTTON} aria-label="Stop answering">
            <span className="size-3 bg-current" aria-hidden />
          </button>
        ) : (
          <button key="send" type="submit" disabled={empty} className={BUTTON} aria-label="Send">
            <ArrowUp className="size-[1.1rem]" aria-hidden />
          </button>
        )}
      </form>
      <p className="mt-2 truncate px-1 text-center text-[13px] text-muted-foreground sm:whitespace-normal">
        {wide ? "Answers are worked out from this company’s own records. They can be wrong, so check the steps shown with each answer." : "Worked out from the company’s records. Can be wrong."}
      </p>
    </div>
  );
}
