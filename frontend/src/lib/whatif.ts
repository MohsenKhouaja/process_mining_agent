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

function pick(m: Record<string, string>): Record<string, number> | undefined {
  const out = Object.fromEntries(Object.entries(m).flatMap(([k, v]) => {
    const n = parseAmount(v);
    return n === null ? [] : [[k, n] as const];
  }));
  return Object.keys(out).length ? out : undefined;
}

export function toOverrides(e: WhatIfEdit): Overrides {
  const o: Overrides = {};
  const rates = pick(e.rates);
  const minutes = pick(e.minutes);
  if (rates) o.role_rates = rates;
  if (minutes) o.handling_minutes = minutes;
  o.exception_rate = Math.min(1, Math.max(0, e.exceptionPct / 100));
  return o;
}

export const isEdited = (w: WhatIf) => w.userSet.length > 0;
