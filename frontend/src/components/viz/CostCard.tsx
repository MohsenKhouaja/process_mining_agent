"use client";

import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useChatRunning, useThreadId } from "@/components/chat/context";
import { runWhatIf } from "@/lib/api";
import { editFrom, isEdited, toOverrides, type WhatIfEdit } from "@/lib/whatif";
import type { CostOutput } from "@/lib/wire/schema";
import { BlockCard } from "./BlockCard";

const DEBOUNCE_MS = 300;

/**
 * A cost estimate whose assumptions you can change in place. Each edit recomputes the figures on the server
 * (no model call) and is kept for the rest of the conversation, so later answers use your numbers.
 */
export function CostCard({ output, toolCallId }: { output: CostOutput; toolCallId: string }) {
  const threadId = useThreadId();
  const running = useChatRunning();
  const [shown, setShown] = useState<CostOutput>(output);
  const w = shown.whatIf ?? null;
  const [edit, setEdit] = useState<WhatIfEdit | null>(() => (output.whatIf ? editFrom(output.whatIf) : null));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const seq = useRef(0);
  const id = useId();

  useEffect(() => () => void (timer.current !== null && clearTimeout(timer.current)), []);

  // charts first; the assumptions table is replaced by the editable panel
  const blocks = w ? shown.blocks.filter((b) => b.spec.type !== "table") : shown.blocks;
  if (!w || !edit || !threadId)
    return (
      <>
        {shown.blocks.map((b, i) => (
          <BlockCard key={i} raw={b} />
        ))}
      </>
    );

  const submit = (next: WhatIfEdit | null, reset = false) => {
    const mine = ++seq.current;
    setBusy(true);
    setProblem(null);
    runWhatIf(threadId, { toolCallId, objectType: w.objectType, automateActivities: w.automateActivities, ...(reset ? { reset: true } : { overrides: toOverrides(next!) }) })
      .then((out) => {
        if (mine !== seq.current) return; // a newer edit is on its way
        setShown(out);
        if (reset && out.whatIf) setEdit(editFrom(out.whatIf));
      })
      .catch((e: { code?: string }) => {
        if (mine === seq.current) setProblem(e?.code === "turn_in_progress" ? "Wait for the answer to finish, then try again." : "Couldn't recompute just now. Try again.");
      })
      .finally(() => mine === seq.current && setBusy(false));
  };

  const change = (next: WhatIfEdit) => {
    setEdit(next);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = window.setTimeout(() => submit(next), DEBOUNCE_MS);
  };

  const unit = w.currency === "currency units" ? "" : w.currency;
  const disabled = running;

  return (
    <div className="space-y-3">
      <div className={`space-y-3 transition-opacity duration-200 ${busy ? "opacity-55" : ""}`} aria-busy={busy}>
        {blocks.map((b, i) => (
          <BlockCard key={i} raw={b} />
        ))}
      </div>

      <section className="rounded-lg border border-dashed bg-muted/30" aria-labelledby={`${id}-h`}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          className="flex w-full items-center gap-2 rounded-lg px-4 py-2.5 text-left text-sm transition-colors hover:bg-muted/60"
        >
          <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden />
          <span id={`${id}-h`} className="font-medium">
            {isEdited(w) ? "Using your numbers" : "Try your own numbers"}
          </span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{open ? "Hide" : <><span className="hidden sm:inline">Rates, minutes, exceptions</span><span className="sm:hidden">Edit</span></>}</span>
        </button>

        {open && (
          <div id={`${id}-panel`} className="space-y-4 border-t px-4 pb-4 pt-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              {w.roles.map((r) => (
                <Field key={`rate-${r.role}`} label={`${r.role}, hourly rate`} suffix={unit ? `${unit}/h` : "/h"}>
                  <input
                    inputMode="decimal"
                    disabled={disabled}
                    value={edit.rates[r.role] ?? ""}
                    onChange={(e) => change({ ...edit, rates: { ...edit.rates, [r.role]: e.target.value } })}
                    className="w-full bg-transparent text-right font-num outline-none disabled:opacity-50"
                    aria-label={`${r.role} hourly rate`}
                  />
                </Field>
              ))}
              {w.activities.map((a) => (
                <Field key={`min-${a.name}`} label={`Minutes per “${a.name}”`} suffix="min">
                  <input
                    inputMode="decimal"
                    disabled={disabled}
                    value={edit.minutes[a.name] ?? ""}
                    onChange={(e) => change({ ...edit, minutes: { ...edit.minutes, [a.name]: e.target.value } })}
                    className="w-full bg-transparent text-right font-num outline-none disabled:opacity-50"
                    aria-label={`Handling minutes per ${a.name}`}
                  />
                </Field>
              ))}
            </div>

            <label className="block">
              <span className="flex items-baseline justify-between text-[0.8125rem] text-muted-foreground">
                <span>Cases that still need a person</span>
                <span className="font-num text-base font-semibold text-foreground">{edit.exceptionPct}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={90}
                step={5}
                disabled={disabled}
                value={edit.exceptionPct}
                onChange={(e) => change({ ...edit, exceptionPct: Number(e.target.value) })}
                className="mt-2 w-full accent-[var(--chart-1)] disabled:opacity-50"
                aria-label="Exception rate, percent of cases that still need a person"
              />
            </label>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
              <span>{disabled ? "Wait for the answer to finish to change these." : "Figures update as you type and carry into your next questions."}</span>
              {isEdited(w) && (
                <button
                  type="button"
                  disabled={disabled || busy}
                  onClick={() => submit(null, true)}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                >
                  <RotateCcw className="size-3.5" aria-hidden /> Reset to defaults
                </button>
              )}
            </div>
            {problem && (
              <p role="status" className="text-xs text-muted-foreground">
                {problem}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function Field({ label, suffix, children }: { label: string; suffix: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[0.8125rem] text-muted-foreground">{label}</span>
      <span className="mt-1 flex h-9 items-center gap-2 rounded-md border bg-card px-3 text-sm shadow-xs focus-within:border-ring/60 focus-within:ring-3 focus-within:ring-ring/20">
        {children}
        <span className="shrink-0 text-xs text-muted-foreground">{suffix}</span>
      </span>
    </label>
  );
}

