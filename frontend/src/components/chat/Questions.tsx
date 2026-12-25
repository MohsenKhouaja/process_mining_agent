import { ArrowRight } from "lucide-react";

/** Questions as full-width rows, one tap each. `tag` marks the first one. */
export function Questions({ list, onAsk, tag }: { list: string[]; onAsk: (q: string) => void; tag?: string }) {
  return (
    <ul className="grid gap-2">
      {list.map((q, i) => (
        <li key={q}>
          <button type="button" onClick={() => onAsk(q)} className="cut-4 group/q flex w-full items-center gap-4 bg-card px-5 py-3.5 text-left text-base leading-snug tracking-[-0.015em] transition-colors hover:bg-secondary sm:px-[22px]">
            <span className="min-w-0 flex-1">
              {tag && i === 0 && <span className="cut-3 label mr-2.5 inline-block bg-signal-soft px-2.5 py-0.5 normal-case tracking-normal text-signal-ink">{tag}</span>}
              {q}
            </span>
            <ArrowRight className="size-[17px] shrink-0 text-primary transition-transform group-hover/q:translate-x-1" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
