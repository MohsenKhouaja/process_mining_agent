"use client";

import { ArrowUpRight, Database, FlaskConical } from "lucide-react";
import type { ChatState } from "@/lib/useObserveChat";
import { Composer } from "./Composer";

const nf = new Intl.NumberFormat("en-US");

export function Welcome({ chat }: { chat: ChatState }) {
  const d = chat.dataset;
  if (!d)
    return (
      <div className="mx-auto mt-24 w-full max-w-2xl space-y-4 px-6" aria-busy>
        {[60, 90, 80, 70].map((w, i) => (
          <div key={i} className="h-6 animate-pulse rounded bg-muted" style={{ width: `${w}%` }} />
        ))}
      </div>
    );
  const f = d.facts;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-5 pb-6 pt-10 sm:pt-14">
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {d.kind === "real" ? <Database className="size-3.5" aria-hidden /> : <FlaskConical className="size-3.5" aria-hidden />}
            {d.kind === "real" ? "Real data, anonymised" : "Simulated company, demo scenario"}
          </p>
          <h1 className="mt-2 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{d.title}</h1>
          <section aria-labelledby="about-h" className="mt-5">
            <h2 id="about-h" className="text-sm font-semibold text-muted-foreground">
              About this company
            </h2>
            <p className="mt-1.5 max-w-[65ch] text-[1.02rem] leading-relaxed">{d.story ?? d.description}</p>
          </section>
          {f && (
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-y py-3 text-sm">
              {[
                ["Events", nf.format(f.events)],
                ["Objects", nf.format(f.objects)],
                ["Activities", String(f.activities)],
                ["Period", f.from && f.to ? `${f.from} to ${f.to}` : "n/a"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-mono text-[0.95rem] tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <section aria-labelledby="try-h" className="mt-7">
            <h2 id="try-h" className="text-sm font-semibold text-muted-foreground">
              Try asking
            </h2>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {(d.starterQuestions ?? []).map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    onClick={() => void chat.send(q)}
                    className="group flex h-full w-full items-start justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-left text-[0.95rem] leading-snug shadow-xs transition-colors hover:border-primary/50 hover:bg-accent"
                  >
                    <span>{q}</span>
                    <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <p className="mt-8 text-xs leading-relaxed text-muted-foreground">{d.attribution}</p>
        </div>
      </div>
      <div className="px-4 pb-4 pt-2">
        <Composer chat={chat} />
      </div>
    </div>
  );
}
