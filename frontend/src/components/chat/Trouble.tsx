"use client";

import { WifiOff } from "lucide-react";

/** Something needed from the network didn't arrive: say so, and offer a reload. */
export function Trouble({ title, text }: { title: string; text: string }) {
  return (
    <div role="alert" className="mx-auto mt-20 flex w-full max-w-md flex-col items-start px-6">
      <span className="cut-4 grid size-11 place-items-center bg-secondary text-destructive">
        <WifiOff className="size-5" aria-hidden />
      </span>
      <h1 className="disp mt-4 text-3xl">{title}</h1>
      <p className="mt-2.5 leading-relaxed text-quiet">{text}</p>
      <button type="button" className="cut-8 mt-5 inline-flex h-12 items-center bg-primary px-6 font-[560] text-primary-foreground transition-colors hover:bg-[var(--deep-2)]" onClick={() => location.reload()}>
        Try again
      </button>
    </div>
  );
}
