"use client";

import { ArrowRight } from "lucide-react";
import { Mascot } from "@/components/brand/Mascot";
import type { ChatState } from "@/lib/useObserveChat";
import { Composer } from "./Composer";
import { KindPill } from "./Header";

const nf = new Intl.NumberFormat("en-US");

export function Welcome({ chat }: { chat: ChatState }) {
  const d = chat.dataset;
  if (!d)
    return (
      <div className="mx-auto mt-16 w-full max-w-3xl space-y-4 px-4 sm:px-6" role="status" aria-busy aria-label="Loading companies">
        <div className="h-5 w-28 animate-pulse rounded-full bg-muted" />
        <div className="h-10 w-3/4 animate-pulse rounded bg-muted" />
        <div className="h-4 w-full animate-pulse rounded bg-muted" />
        <div className="h-4 w-5/6 animate-pulse rounded bg-muted" />
        <div className="mt-8 h-16 w-full animate-pulse rounded bg-muted" />
      </div>
    );
  const f = d.facts;
  const others = chat.datasets.filter((x) => x.id !== d.id);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 pb-8 pt-8 sm:px-6 sm:pt-12">
          <div className="flex items-center gap-3">
            <Mascot className="size-11" label="Observe" />
            <KindPill kind={d.kind} />
          </div>
          <h1 className="mt-4 text-[1.875rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.5rem]">{d.title}</h1>
          <p className="mt-4 max-w-[62ch] text-[1.0625rem] leading-relaxed text-muted-foreground">{d.story ?? d.description}</p>

          {f && (
            <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-5 sm:grid-cols-4">
              {[
                ["Events", nf.format(f.events)],
                ["Objects", nf.format(f.objects)],
                ["Activities", String(f.activities)],
                ["Period", f.from && f.to ? `${f.from.slice(0, 7)} to ${f.to.slice(0, 7)}` : "n/a"],
              ].map(([k, v]) => (
                <div key={k} className={k === "Period" ? "col-span-2 sm:col-span-1" : ""}>
                  <dt className="eyebrow text-muted-foreground">{k}</dt>
                  <dd className="font-num mt-1 whitespace-nowrap font-heading text-xl font-semibold tracking-tight">{v}</dd>
                </div>
              ))}
            </dl>
          )}

          <section aria-labelledby="try-h" className="mt-9">
            <h2 id="try-h" className="text-base font-semibold">
              Start with a question
            </h2>
            <ul className="mt-3 divide-y border-y">
              {(d.starterQuestions ?? []).map((q) => (
                <li key={q}>
                  <button type="button" onClick={() => void chat.send(q)} className="group -mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-md px-2 py-3.5 text-left transition-colors hover:bg-muted/70">
                    <span className="text-[1rem] leading-snug">{q}</span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Or type your own below.</p>
          </section>

          {others.length > 0 && (
            <section aria-labelledby="others-h" className="mt-9">
              <h2 id="others-h" className="text-base font-semibold">
                Switch company
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {others.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => chat.select(o.id)} className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm transition-colors hover:border-foreground/30 hover:bg-muted">
                      <i className={`size-1.5 rounded-full ${o.kind === "real" ? "bg-chart-1" : "bg-muted-foreground/60"}`} aria-hidden />
                      {o.shortTitle}
                      <span className="sr-only">{o.kind === "real" ? " (real, anonymised data)" : " (simulated company)"}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">Switching starts a new conversation.</p>
            </section>
          )}

          <p className="mt-10 border-t pt-4 text-xs leading-relaxed text-muted-foreground">
            {d.kind === "simulated" ? "A fictional company in a demo scenario. " : ""}
            {d.attribution}
          </p>
        </div>
      </div>
      <div className="shrink-0 border-t bg-background/90 px-4 pb-3 pt-3 backdrop-blur sm:px-6">
        <Composer chat={chat} />
      </div>
    </div>
  );
}
