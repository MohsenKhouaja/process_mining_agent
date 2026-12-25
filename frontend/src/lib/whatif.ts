/** The cost card's live what-if: pure logic (no React), so it can be tested on its own. */
export type WhatIf = {
  objectType: string;
  automateActivities: string[];
  exceptionRate: number;
  currency: string;
  activities: { name: string; minutes: number; role: string }[];
  roles: { role: string; rate: number }[];
  userSet: string[];
};

/** What the inputs hold: raw text for numbers (so typing "1," doesn't fight the user), a whole percent for the slider. */
export type WhatIfEdit = { rates: Record<string, string>; minutes: Record<string, string>; exceptionPct: number };

export type Overrides = { role_rates?: Record<string, number>; handling_minutes?: Record<string, number>; exception_rate?: number };

const num = (v: number) => String(Math.round(v * 100) / 100);

export function editFrom(w: WhatIf): WhatIfEdit {
  return {
    rates: Object.fromEntries(w.roles.map((r) => [r.role, num(r.rate)])),
    minutes: Object.fromEntries(w.activities.map((a) => [a.name, num(a.minutes)])),
    exceptionPct: Math.round(w.exceptionRate * 100),
  };
}

/** A non-negative number from what the user typed, or null while it isn't one yet. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[,\s]/g, "");
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) && v >= 0 ? v : null;
}

/** Sane upper bounds: past these a figure is a typo, not an assumption. */
export const LIMITS = { rate: 1000, minutes: 480 } as const;

/** What is wrong with a typed amount, in words for the field's hint; null when it can be used. */
export function amountProblem(text: string, max: number): string | null {
  const t = text.replace(/[,\s]/g, "");
  if (!t) return "Enter a number.";
  const v = Number(t);
  if (!Number.isFinite(v)) return "Enter a number, like 45.";
  if (v < 0) return "Use a number of 0 or more.";
  if (v > max) return `Use a number up to ${max.toLocaleString("en-US")}.`;
  return null;
}

const usable = (text: string, max: number): number | null => (amountProblem(text, max) === null ? parseAmount(text) : null);
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/**
 * Only what the user changed from the figures on screen (`base`, the server's current assumptions). Fields still being
 * typed, or out of range, are left out, so a half-typed number never recomputes the card.
 */
export function toOverrides(e: WhatIfEdit, base: WhatIf): Overrides {
  const o: Overrides = {};
  const rates: Record<string, number> = {};
  for (const r of base.roles) {
    const v = usable(e.rates[r.role] ?? "", LIMITS.rate);
    if (v !== null && !same(v, r.rate)) rates[r.role] = v;
  }
  const minutes: Record<string, number> = {};
  for (const a of base.activities) {
    const v = usable(e.minutes[a.name] ?? "", LIMITS.minutes);
    if (v !== null && !same(v, a.minutes)) minutes[a.name] = v;
  }
  if (Object.keys(rates).length) o.role_rates = rates;
  if (Object.keys(minutes).length) o.handling_minutes = minutes;
  const ex = Math.min(1, Math.max(0, e.exceptionPct / 100));
  if (Math.round(ex * 100) !== Math.round(base.exceptionRate * 100)) o.exception_rate = ex;
  return o;
}

export const hasOverrides = (o: Overrides) => Object.keys(o).length > 0;

export const isEdited = (w: WhatIf) => w.userSet.length > 0;
