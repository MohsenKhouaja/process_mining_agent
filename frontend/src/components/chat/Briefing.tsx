"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { companyById, type Company } from "@/lib/companies";
import type { ChatState } from "@/lib/useObserveChat";
import type { Dataset } from "@/lib/wire/schema";
import { Composer } from "./Composer";
import { KindChip } from "./Header";
import { CompanyAvatar } from "./Rail";

const nf = new Intl.NumberFormat("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${iso.slice(0, 4)}`.trim();

/** Counts up from 0 once, eased; instant when the visitor prefers less motion. */
function useCountUp(to: number, ms = 1100) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    const dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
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
  }, [to, ms]);
  return n;
}

function Stat({ value, label, delay, text }: { value?: number; label: string; delay: number; text?: string }) {
  const n = useCountUp(value ?? 0);
  return (
    <div className="rise rounded-[18px] border bg-card px-4 py-3.5" style={{ animationDelay: `${delay}s` }}>
      {text ? <div className="py-[5px] text-[19px] font-[650] leading-tight tracking-[-0.03em]">{text}</div> : <div className="font-num text-[26px] font-[650] leading-tight tracking-[-0.03em]">{nf.format(n)}</div>}
      <div className="mt-0.5 text-[12.5px] text-muted-foreground">{label}</div>
    </div>
  );
}

function Section({ title, note, delay, children }: { title: string; note?: string; delay: number; children: React.ReactNode }) {
  return (
    <section className="rise mt-9" style={{ animationDelay: `${delay}s` }}>
      <h2 className="mb-3 flex justify-between gap-3 font-mono text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {title}
        {note && <span className="text-right font-sans text-[13px] font-normal normal-case tracking-normal">{note}</span>}
      </h2>
      {children}
    </section>
  );
}

function Cast({ co }: { co: Company }) {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setGrown(true), 350);
    return () => clearTimeout(t);
  }, []);
  const max = Math.max(...co.cast.map((c) => c[1]));
  return (
    <ul className="grid gap-[7px]">
      {co.cast.map(([name, v], i) => (
        <li key={name} className="grid grid-cols-[110px_1fr_56px] items-center gap-3 text-sm sm:grid-cols-[150px_1fr_70px]">
          <span>{name}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-secondary">
            <i
              className={`block h-full origin-left rounded-full transition-transform duration-1000 ease-[cubic-bezier(.16,1,.3,1)] ${i === 0 ? "bg-signal" : "bg-[var(--chart-base)]"}`}
              style={{ transform: `scaleX(${grown ? Math.max(0.03, Math.sqrt(v / max)) : 0})` }}
            />
          </span>
          <span className="text-right font-mono text-[13px] text-muted-foreground">{nf.format(v)}</span>
        </li>
      ))}
    </ul>
  );
}

function UsualPath({ co }: { co: Company }) {
  return (
    <>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-label="The most common path, step by step">
        {co.path.map((s, i) => (
          <li key={i} className="contents">
            {i > 0 && (
              <span className="text-xs text-muted-foreground" aria-hidden>
                →
              </span>
            )}
            <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-[7px] text-[13.5px] ${s.hot ? "border-transparent bg-signal-soft font-semibold text-signal-ink" : "bg-card"}`}>
              {s.step}
              {s.repeat && <span className={`rounded-full px-1.5 py-px font-mono text-[11px] ${s.hot ? "bg-signal/20 text-signal-ink" : "bg-secondary text-muted-foreground"}`}>×{s.repeat}</span>}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3.5 text-[14.5px] leading-relaxed text-muted-foreground">
        Only <b className="font-semibold text-foreground">{co.pathShare}%</b> of {co.caseLabel}s follow exactly this path, taking a median of <b className="font-semibold text-foreground">{co.pathDays} days</b>. The rest take {nf.format(co.paths - 1)} other paths, and the slowest 10% need more than{" "}
        <b className="font-semibold text-foreground">{Math.round(co.p90)} days</b>.
      </p>
    </>
  );
}

/** The case file: what this company does and what its log holds, before (or above) any question. */
export function CaseFile({ d, cover = true }: { d: Dataset; cover?: boolean }) {
  const co = companyById(d.id);
  const f = d.facts;
  const period = co?.period ?? (f?.from && f?.to ? `${month(f.from)} – ${month(f.to)}` : "");
  return (
    <div>
      {cover && (
        <div data-kind={d.kind} className="case-cover rise relative isolate overflow-hidden rounded-[28px] px-6 pb-6 pt-6 sm:px-[30px] sm:pb-7 sm:pt-[30px]">
          <div className="grain" style={{ zIndex: -1 }} />
          <div className="mb-3.5 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em] text-background/85">
            Case file
            {co && <span className="rounded-full bg-background/20 px-2.5 py-1 font-sans text-xs normal-case tracking-normal text-background backdrop-blur-md">{co.process}</span>}
            <span className={`rounded-full px-2.5 py-1 font-sans text-xs normal-case tracking-normal backdrop-blur-md ${d.kind === "real" ? "bg-background text-foreground" : "bg-background/20 text-background"}`}>{d.kind === "real" ? "real data, anonymised" : "simulated"}</span>
          </div>
          <h1 className="disp mb-11 max-w-[18ch] text-[clamp(30px,3.6vw,46px)] text-background sm:mb-[70px]">{co?.title ?? d.title}</h1>
          <p className="max-w-[44rem] text-base leading-relaxed">{d.story ?? d.description}</p>
        </div>
      )}
      <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat value={f?.events ?? co?.events} label="events in the log" delay={0.08} />
        {co ? <Stat value={co.cases} label={`${co.caseLabel}s, start to finish`} delay={0.12} /> : <Stat value={f?.objects} label="objects in the log" delay={0.12} />}
        {co ? <Stat value={co.paths} label="different paths they take" delay={0.16} /> : <Stat value={f?.activities} label="kinds of step" delay={0.16} />}
        <Stat text={period || "n/a"} label="period covered" delay={0.2} />
      </div>
      {co && (
        <>
          <Section title="Who and what is in the log" note={co.caseNote} delay={0.24}>
            <Cast co={co} />
          </Section>
          <Section title="The usual path" delay={0.32}>
            <UsualPath co={co} />
          </Section>
          <Section title="Where to look first" delay={0.4}>
            <ul className="flex flex-wrap gap-2">
              {co.suspects.map((s) => (
                <li key={s} className="rounded-full bg-signal-soft px-3.5 py-2 text-sm text-signal-ink">
                  {s}
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </div>
  );
}

/** The collapsed case file at the top of a conversation; opens to the full briefing. */
export function MiniCaseFile({ d }: { d: Dataset }) {
  const [open, setOpen] = useState(false);
  const co = companyById(d.id);
  return (
    <div className="mb-6 mt-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3.5 rounded-[18px] border bg-card px-3.5 py-3 text-left transition-colors hover:border-foreground/20">
        <CompanyAvatar d={d} className="size-[38px] rounded-xl text-xs" />
        <span className="min-w-0">
          <b className="block truncate text-[14.5px] font-semibold">{co?.title ?? d.title}</b>
          <small className="block truncate text-[12.5px] text-muted-foreground">
            {co ? `${co.process} · ${nf.format(co.events)} events · ${nf.format(co.cases)} ${co.caseLabel}s` : d.shortTitle}
          </small>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground">
          {open ? "Hide case file" : "Show case file"}
          <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </span>
      </button>
      {open && (
        <div className="mt-3">
          <p className="mb-1 text-[15px] leading-relaxed text-muted-foreground">{d.story ?? d.description}</p>
          <CaseFile d={d} cover={false} />
        </div>
      )}
    </div>
  );
}

export function Briefing({ chat }: { chat: ChatState }) {
  const d = chat.dataset;
  if (!d)
    return (
      <div className="mx-auto mt-6 w-full max-w-[820px] space-y-3 px-4 sm:px-7" role="status" aria-busy aria-label="Loading the case file">
        <div className="h-72 w-full animate-pulse rounded-[28px] bg-secondary" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-[18px] bg-secondary" />
          ))}
        </div>
      </div>
    );
  const qs = d.starterQuestions ?? [];
  const [featured, ...rest] = qs;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[820px] px-4 pb-10 pt-2 sm:px-7">
          <CaseFile key={d.id} d={d} />
          {featured && (
            <Section title="Ask a first question" delay={0.48}>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button type="button" onClick={() => void chat.send(featured)} className="flex flex-col gap-2 rounded-[18px] border border-foreground bg-foreground px-4 py-[15px] text-left text-[14.5px] leading-snug text-background transition-transform hover:-translate-y-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-[0.06em] opacity-65">Try this</span>
                  {featured}
                </button>
                {rest.slice(0, 3).map((q) => (
                  <button key={q} type="button" onClick={() => void chat.send(q)} className="rounded-[18px] border bg-card px-4 py-[15px] text-left text-[14.5px] leading-snug transition-[transform,border-color] hover:-translate-y-0.5 hover:border-foreground/25">
                    {q}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-xs text-muted-foreground">Or type your own below.</p>
            </Section>
          )}
          <p className="mt-10 border-t pt-4 text-xs leading-relaxed text-muted-foreground">
            <KindChip kind={d.kind} className="mr-2 !py-0.5" />
            {d.kind === "simulated" ? "A fictional company in a demo scenario. " : ""}
            {d.attribution}
          </p>
        </div>
      </div>
      <div className="dock shrink-0 px-3 pb-3 sm:px-7 sm:pb-4">
        <Composer chat={chat} />
      </div>
    </div>
  );
}
