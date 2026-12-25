"use client";

import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useChatRunning, useThreadId } from "@/components/chat/context";
import { runWhatIf } from "@/lib/api";
import { isCurrencyCode } from "@/lib/format";
import { amountProblem, editFrom, hasOverrides, isEdited, LIMITS, toOverrides, type WhatIfEdit } from "@/lib/whatif";
import type { ChartBlock, CostOutput } from "@/lib/wire/schema";
import { BlockCard } from "./BlockCard";

const DEBOUNCE_MS = 300;

/** Role names from the cost profile, with abbreviations spelled out for display ("AR clerk" → accounts receivable). */
const roleLabel = (r: string) => r.replace(/\bAR\b/, "Accounts receivable").replace(/\bAP\b/, "Accounts payable");
const noun = (t: string) => {
  const n = t.replace(/_/g, " ");
  return n.endsWith("s") && !n.endsWith("ss") ? n.slice(0, -1) : n;
};

/**
 * A cost estimate whose assumptions you can change in place. Each edit recomputes the figures on the server
 * (no model call) and is kept for the rest of the conversation, so later answers use your numbers.
 */
export function CostCard({ output, toolCallId }: { output: CostOutput; toolCallId: string }) {
  const threadId = useThreadId();
  const running = useChatRunning();
  const [shown, setShown] = useState<CostOutput>(output);
  const [before, setBefore] = useState<ChartBlock | null>(null);
  const w = shown.whatIf ?? null;
  const [edit, setEdit] = useState<WhatIfEdit | null>(() => (output.whatIf ? editFrom(output.whatIf) : null));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const heading = useRef<HTMLButtonElement>(null);
  const seq = useRef(0);
  const id = useId();

  useEffect(() => () => void (timer.current !== null && clearTimeout(timer.current)), []);

  // charts first; the assumptions table is replaced by the editable panel
  const blocks = w ? shown.blocks.filter((b) => b.spec.type !== "table") : shown.blocks;
  const currency = w?.currency ?? null;
  if (!w || !edit || !threadId)
    return (
      <>
        {shown.blocks.map((b, i) => (
          <BlockCard key={i} raw={b} currency={currency} />
        ))}
      </>
    );

  const submit = (next: WhatIfEdit | null, reset = false) => {
    const mine = ++seq.current;
    setBusy(true);
    setProblem(null);
    const prevStat = shown.blocks.find((b) => b.spec.type === "stat") ?? null;
    runWhatIf(threadId, { toolCallId, objectType: w.objectType, automateActivities: w.automateActivities, ...(reset ? { reset: true } : { overrides: toOverrides(next!, w) }) })
      .then((out) => {
        if (mine !== seq.current) return; // a newer edit is on its way
        setBefore(prevStat);
        setShown(out);
        if (reset && out.whatIf) {
          setEdit(editFrom(out.whatIf));
          heading.current?.focus(); // the Reset button goes away: keep focus in the panel
        }
      })
      .catch((e: { code?: string }) => {
        if (mine === seq.current) setProblem(e?.code === "turn_in_progress" ? "Wait for the answer to finish, then try again." : "Couldn't recompute just now. Try again.");
      })
      .finally(() => mine === seq.current && setBusy(false));
  };

  const change = (next: WhatIfEdit) => {
    setEdit(next);
    if (timer.current !== null) clearTimeout(timer.current);
    // a half-typed or out-of-range number never recomputes: the figures stay on the last good numbers
    if (!hasOverrides(toOverrides(next, w))) return;
    timer.current = window.setTimeout(() => submit(next), DEBOUNCE_MS);
  };

  const known = isCurrencyCode(w.currency);
  const disabled = running;
  const what = noun(w.objectType);

  return (
    <div className="space-y-3">
      <div className={`space-y-3 transition-opacity duration-200 ${busy ? "opacity-55" : ""}`} aria-busy={busy}>
        {blocks.map((b, i) => (
          <BlockCard key={i} raw={b} currency={w.currency} previous={b.spec.type === "stat" ? before : null} />
        ))}
        {!known && <p className="px-1 text-sm text-muted-foreground">Amounts are in the company&apos;s own currency; the records don&apos;t say which.</p>}
      </div>

      <section className="cut-6 bg-card" aria-labelledby={`${id}-h`}>
        <button
          ref={heading}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          className="flex w-full items-center cut-6 gap-3 px-5 py-4 text-left text-[15px] transition-colors hover:bg-secondary/50 sm:px-[26px]"
        >
          <SlidersHorizontal className="size-4 text-primary" aria-hidden />
          <span id={`${id}-h`} className="font-[560]">
            {isEdited(w) ? "Using your numbers" : "Try your own numbers"}
          </span>
          <span className="ml-auto shrink-0 text-sm text-muted-foreground">{open ? "Hide" : <><span className="hidden sm:inline">Rates, minutes, exceptions</span><span className="sm:hidden">Edit</span></>}</span>
        </button>

        {open && (
          <div id={`${id}-panel`} className="space-y-5 px-5 pb-5 pt-1 sm:px-[26px]">
            <div className="grid gap-3 sm:grid-cols-2">
              {w.roles.map((r) => {
                const text = edit.rates[r.role] ?? "";
                const bad = amountProblem(text, LIMITS.rate);
                const fid = `${id}-rate-${r.role}`;
                return (
                  <Field key={`rate-${r.role}`} label={`${roleLabel(r.role)}’s pay`} suffix={known ? `${w.currency}/h` : "per hour"} problem={bad} problemId={`${fid}-p`}>
                    <input
                      inputMode="decimal"
                      disabled={disabled}
                      value={text}
                      onChange={(e) => change({ ...edit, rates: { ...edit.rates, [r.role]: e.target.value } })}
                      className="w-full bg-transparent text-right font-num outline-none disabled:opacity-50"
                      aria-label={`${roleLabel(r.role)}’s pay`}
                      aria-invalid={bad ? true : undefined}
                      aria-describedby={bad ? `${fid}-p` : undefined}
                    />
                  </Field>
                );
              })}
              {w.activities.map((a) => {
                const text = edit.minutes[a.name] ?? "";
                const bad = amountProblem(text, LIMITS.minutes);
                const fid = `${id}-min-${a.name}`;
                return (
                  <Field key={`min-${a.name}`} label={`Minutes per “${a.name}”`} suffix="min" problem={bad} problemId={`${fid}-p`}>
                    <input
                      inputMode="decimal"
                      disabled={disabled}
                      value={text}
                      onChange={(e) => change({ ...edit, minutes: { ...edit.minutes, [a.name]: e.target.value } })}
                      className="w-full bg-transparent text-right font-num outline-none disabled:opacity-50"
                      aria-label={`Minutes of work per ${a.name}`}
                      aria-invalid={bad ? true : undefined}
                      aria-describedby={bad ? `${fid}-p` : undefined}
                    />
                  </Field>
                );
              })}
            </div>

            <label className="block">
              <span className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
                <span>{what.charAt(0).toUpperCase() + what.slice(1)}s that still need a person</span>
                <span className="font-pixel text-xl text-primary">{edit.exceptionPct}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={90}
                step={5}
                disabled={disabled}
                value={edit.exceptionPct}
                onChange={(e) => change({ ...edit, exceptionPct: Number(e.target.value) })}
                className="px-range mt-2 w-full disabled:opacity-50"
                aria-label={`Percent of ${what}s that still need a person`}
              />
            </label>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
              <span>{disabled ? "Wait for the answer to finish to change these." : "Figures update as you type and carry into your next questions."}</span>
              {isEdited(w) && (
                <button
                  type="button"
                  disabled={disabled || busy}
                  onClick={() => submit(null, true)}
                  className="ml-auto inline-flex items-center cut-4 h-9 gap-2 bg-secondary px-4 font-[540] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                >
                  <RotateCcw className="size-3.5" aria-hidden /> Reset to defaults
                </button>
              )}
            </div>
            {problem && (
              <p role="status" className="text-sm text-muted-foreground">
                {problem}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function Field({ label, suffix, problem, problemId, children }: { label: string; suffix: string; problem?: string | null; problemId?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={`cut-3 mt-1 flex h-11 items-center gap-2 bg-background px-3.5 text-[15px] ${problem ? "shadow-[inset_0_-3px_var(--destructive)]" : "focus-within:shadow-[inset_0_-3px_var(--ring)]"}`}>
        {children}
        <span className="shrink-0 text-sm text-muted-foreground">{suffix}</span>
      </span>
      {problem && (
        <span id={problemId} className="mt-1 block text-sm text-destructive">
          {problem} The figures above still use the last number that worked.
        </span>
      )}
    </label>
  );
}

