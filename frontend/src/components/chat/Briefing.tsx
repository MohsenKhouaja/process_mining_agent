"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { companyById, type Company } from "@/lib/companies";
import type { ChatState } from "@/lib/useObserveChat";
import type { Dataset } from "@/lib/wire/schema";
import { PixelIcon } from "@/components/pixel/PixelIcon";
import { CompanyScene } from "@/components/pixel/PixelArt";
import { Composer } from "./Composer";
import { KindChip } from "./Header";
import { Questions } from "./Questions";

const nf = new Intl.NumberFormat("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${iso.slice(0, 4)}`.trim();

/**
 * The briefing's entrance (cover rise, count-up, bars growing) plays once per company per browser session. A new
 * conversation or coming back to a company shows the figures straight away: a working screen shouldn't replay a show.
 */
const SEEN_KEY = "observe-briefed";
const readSeen = (): string[] => {
  try {
    const v = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const markSeen = (id: string) => {
  try {
    const seen = readSeen();
    if (!seen.includes(id)) sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, id]));
  } catch {
    /* storage blocked: the entrance just plays again */
  }
};
const AnimateContext = createContext(false);

/** Counts up from 0 once, eased; instant when the visitor prefers less motion or has seen it already. */
function useCountUp(to: number, ms = 1100) {
  const animate = useContext(AnimateContext);
  const [n, setN] = useState(animate ? 0 : to);
  useEffect(() => {
    const t0 = performance.now();
    const dur = !animate || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
    let raf = 0;
    const f = (t: number) => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1;
      setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    // a background tab may never run the frame: land on the number anyway
    const done = setTimeout(() => setN(to), dur + 200);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(done);
    };
  }, [to, ms, animate]);
  return n;
}

function Stat({ value, label, delay, text }: { value?: number; label: string; delay: number; text?: string }) {
  const n = useCountUp(value ?? 0);
  const animate = useContext(AnimateContext);
  return (
    <div className={`${animate ? "rise" : ""} cut-4 bg-card px-[18px] py-3.5 sm:px-[22px]`} style={animate ? { animationDelay: `${delay}s` } : undefined}>
      {text ? <div className="py-[5px] text-balance text-[17px] font-[560] leading-[1.55] tracking-[-0.025em] text-primary sm:whitespace-nowrap">{text}</div> : <div className="font-pixel text-[28px] leading-tight text-primary">{nf.format(n)}</div>}
      <div className="mt-0.5 text-sm leading-snug text-muted-foreground">{label}</div>
    </div>
  );
}

function Section({ title, note, children, className = "mt-9" }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={className}>
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <h2 className="text-[22px] font-[560] leading-tight tracking-[-0.035em] text-foreground">{title}</h2>
        {note && <p className="text-[15px] text-muted-foreground">{note[0]!.toUpperCase() + note.slice(1)}</p>}
      </div>
      {children}
    </section>
  );
}

function Cast({ co }: { co: Company }) {
  const animate = useContext(AnimateContext);
  const [grown, setGrown] = useState(!animate);
  useEffect(() => {
    const t = setTimeout(() => setGrown(true), 350);
    return () => clearTimeout(t);
  }, []);
  const max = Math.max(...co.cast.map((c) => c[1]));
  return (
    <ul className="cut-6 bg-card px-[18px] py-3.5 sm:px-6 sm:py-4">
      {co.cast.map(([name, v]) => (
        <li key={name} className="grid grid-cols-[112px_1fr_52px] items-center gap-2.5 py-1.5 leading-snug sm:grid-cols-[150px_1fr_60px] sm:gap-4">
          <span className="first-letter:uppercase">{name}</span>
          <i className="px-bar transition-[width] duration-700 ease-[cubic-bezier(.2,.7,.2,1)]" style={{ width: grown ? `${(100 * v) / max}%` : 0 }} />
          <span className="text-right font-num text-quiet">{nf.format(v)}</span>
        </li>
      ))}
    </ul>
  );
}

function UsualPath({ co }: { co: Company }) {
  return (
    <>
      <ol className="route cut-6 bg-card py-6 pl-6 pr-3.5 text-[15px] leading-snug text-quiet" aria-label="The most common path, step by step">
        {co.path.map((s, i) => (
          <li key={i} data-hot={s.hot || undefined} className={s.hot ? "text-foreground" : ""}>
            <span className="inline-block first-letter:uppercase">{s.step}</span>
            {s.repeat && <span className="text-sm text-muted-foreground"> {s.repeat} times</span>}
          </li>
        ))}
      </ol>
      <p className="mt-4 max-w-[42rem] leading-relaxed text-quiet">
        Only <b className="font-[560] text-foreground">{co.pathShare}%</b> of {co.caseLabel}s follow exactly this path, taking a median of <b className="font-[560] text-foreground">{co.pathDays} days</b>. The rest take {nf.format(co.paths - 1)} other paths, and the slowest 10% need more than{" "}
        <b className="font-[560] text-foreground">{Math.round(co.p90)} days</b>.
      </p>
    </>
  );
}

/** The suspects: each one asks the analyst about it (and reads as a question, not a tag). */
function Suspects({ co, onAsk }: { co: Company; onAsk?: (q: string) => void }) {
  if (!onAsk)
    return (
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-signal-ink">
        {co.suspects.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    );
  return (
    <ul className="flex flex-wrap gap-2">
      {co.suspects.map((s) => (
        <li key={s}>
          <button type="button" onClick={() => onAsk(`What is going on with ${s}?`)} className="cut-6 inline-flex h-[42px] items-center gap-2.5 bg-signal-soft px-[18px] text-[15px] text-signal-ink transition-colors hover:bg-[#eedccf]">
            <PixelIcon name="search" className="size-3.5" />
            <span>
              <span className="sr-only">Ask about </span>
              {s}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The four figures under the cover. */
function Stats({ d, co }: { d: Dataset; co?: Company }) {
  const f = d.facts;
  const period = co?.period ?? (f?.from && f?.to ? `${month(f.from)} – ${month(f.to)}` : "");
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(3,1fr)_auto]">
      <Stat value={f?.events ?? co?.events} label="steps recorded" delay={0.08} />
      {co ? <Stat value={co.cases} label={`${co.caseLabel}s, start to finish`} delay={0.12} /> : <Stat value={f?.objects} label="things tracked" delay={0.12} />}
      {co ? <Stat value={co.paths} label="different routes" delay={0.16} /> : <Stat value={f?.activities} label="kinds of step" delay={0.16} />}
      <Stat text={period || "n/a"} label="period covered" delay={0.2} />
    </div>
  );
}

function Cover({ d, co }: { d: Dataset; co?: Company }) {
  return (
    <>
      <div className="cut-6 relative isolate h-[clamp(282px,38vh,348px)] overflow-hidden bg-[#f7f9fb] px-4 pt-7 text-center sm:px-6 sm:pt-8">
        <CompanyScene id={d.id} />
        <p className="label text-quiet">
          {co ? `${co.process}, ` : ""}
          {d.kind === "real" ? "real data" : "simulated"}
        </p>
        <h1 className="disp mx-auto mt-1.5 max-w-[15em] text-[clamp(30px,3.5vw,44px)]">{co?.title ?? d.title}</h1>
      </div>
      <p className="mt-5 max-w-[46rem] text-[17px] leading-relaxed text-quiet">{d.story ?? d.description}</p>
    </>
  );
}

/** Who is involved, the usual route and where to look: the part of the briefing below the first questions. */
function Details({ co, onAsk }: { co: Company; onAsk?: (q: string) => void }) {
  return (
    <>
      <Section title="Who and what is involved" note={co.caseNote}>
        <Cast co={co} />
      </Section>
      <Section title="The usual route">
        <UsualPath co={co} />
      </Section>
      <Section title="Where to look first">
        <Suspects co={co} onAsk={onAsk} />
      </Section>
    </>
  );
}

/** The company briefing without the cover, as the collapsed card at the top of a conversation opens it. */
export function CaseFile({ d, onAsk }: { d: Dataset; onAsk?: (q: string) => void }) {
  const co = companyById(d.id);
  return (
    <AnimateContext.Provider value={false}>
      <Stats d={d} co={co} />
      {co && <Details co={co} onAsk={onAsk} />}
    </AnimateContext.Provider>
  );
}

/** The collapsed briefing at the top of a conversation; opens to the full one. */
export function MiniCaseFile({ d, onAsk }: { d: Dataset; onAsk?: (q: string) => void }) {
  const [open, setOpen] = useState(false);
  const co = companyById(d.id);
  return (
    <div className="mb-6 mt-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="cut-6 flex w-full items-center gap-3.5 bg-secondary px-5 py-3 text-left transition-colors hover:bg-accent">
        <span className="min-w-0">
          <b className="block truncate text-[15px] font-[560]">{co?.title ?? d.title}</b>
          <small className="block truncate text-sm text-muted-foreground">
            {co ? `${co.process} · ${nf.format(co.events)} steps recorded · ${nf.format(co.cases)} ${co.caseLabel}s` : d.shortTitle}
          </small>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2 text-[15px] text-primary">
          <span className="hidden sm:inline">{open ? "Hide" : "About this company"}</span>
          <PixelIcon name="open" className={`size-3 transition-transform ${open ? "-rotate-90" : "rotate-90"}`} />
        </span>
      </button>
      {open && (
        <div className="mt-5 pb-4">
          <p className="mb-4 max-w-[40rem] leading-relaxed text-quiet">{d.story ?? d.description}</p>
          <CaseFile d={d} onAsk={onAsk} />
        </div>
      )}
    </div>
  );
}

function Starters({ chat, d }: { chat: ChatState; d: Dataset }) {
  const list = (d.starterQuestions ?? []).slice(0, 4);
  if (!list.length) return null;
  return (
    <Section title="Ask a first question" note="Or type your own below" className="mt-8">
      <Questions list={list} onAsk={(q) => void chat.send(q)} tag="Try this" />
    </Section>
  );
}

export function Briefing({ chat }: { chat: ChatState }) {
  const d = chat.dataset;
  const id = d?.id ?? null;
  // decided once per company while this briefing is on screen; remembered after it has played
  const animate = useMemo(() => !!id && !readSeen().includes(id), [id]);
  useEffect(() => {
    if (id) markSeen(id);
  }, [id]);
  if (!d)
    return (
      <div className="mx-auto w-full max-w-[896px] space-y-2 px-4 pt-2 sm:px-7" role="status" aria-busy aria-label="Loading the company briefing">
        <div className="cut-6 h-72 w-full bg-secondary" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="cut-4 h-20 bg-secondary" />
          ))}
        </div>
      </div>
    );
  const co = companyById(d.id);
  const ask = (q: string) => void chat.send(q);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* keyed on the company: switching starts at the top of the new briefing, not at the old scroll offset */}
      <div key={d.id} className="relative min-h-0 flex-1 overflow-y-auto">
        <AnimateContext.Provider value={animate}>
          <div className="mx-auto flex w-full max-w-[896px] flex-col px-4 pb-10 pt-2 sm:px-7">
            <Cover d={d} co={co} />
            {/* phones: the first questions come straight after the cover; wider screens fit the figures above them */}
            <div className="order-2 mt-6 sm:order-1 sm:mt-5">
              <Stats d={d} co={co} />
            </div>
            <div className="order-1 sm:order-2">
              <Starters chat={chat} d={d} />
            </div>
            <div className="order-3">
              {co && <Details co={co} onAsk={ask} />}
              <p className="mt-10 text-[13px] leading-relaxed text-muted-foreground">
                <KindChip kind={d.kind} className="mr-2.5 !py-0.5" />
                {d.kind === "simulated" ? "A fictional company in a demo scenario. " : ""}
                {d.attribution}
              </p>
            </div>
          </div>
        </AnimateContext.Provider>
      </div>
      <div className="dock shrink-0 px-3 pb-3 sm:px-7 sm:pb-4">
        <Composer chat={chat} />
      </div>
    </div>
  );
}
