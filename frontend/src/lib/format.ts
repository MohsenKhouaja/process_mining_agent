import type { NumberFormat } from "./wire/schema";

const nf = (min: number, max: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max });
const INT = nf(0, 0);
const D1 = nf(1, 1);
const D2 = nf(2, 2);
const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** An ISO 4217 code such as "EUR". Anything else ("currency units") means the records don't say which currency. */
export const isCurrencyCode = (c: string | null | undefined): c is string => !!c && /^[A-Z]{3}$/.test(c);

/**
 * Formats one cell. Strings pass through; a missing value is an em dash.
 * Money (`currency0`) gets a currency sign only when the currency is actually known: no dataset states one today, so
 * by default it is a plain whole number and the card says the currency isn't recorded.
 */
export function formatValue(v: string | number | null | undefined, format?: NumberFormat | null, currency?: string | null): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v;
  if (!Number.isFinite(v)) return String(v);
  switch (format) {
    case "integer":
      return INT.format(v);
    case "decimal1":
      return D1.format(v);
    case "decimal2":
      return D2.format(v);
    case "percent1":
      return `${D1.format(v)}%`;
    case "currency0":
      return isCurrencyCode(currency) ? new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(v) : INT.format(v);
    case "days1":
      return `${D1.format(v)} d`;
    case "compact":
      return COMPACT.format(v);
    default:
      return Number.isInteger(v) ? INT.format(v) : nf(0, 2).format(v);
  }
}

/** Short axis tick: compact for big numbers, never wider than ~28 chars. */
export function formatTick(v: string | number, format?: NumberFormat | null): string {
  if (typeof v === "string") return v.length > 28 ? `${v.slice(0, 27)}…` : v;
  if (format === "percent1") return `${INT.format(v)}%`;
  if (format === "currency0") return COMPACT.format(v);
  return Math.abs(v) >= 10_000 ? COMPACT.format(v) : formatValue(v, format === "days1" ? "decimal1" : format);
}

/** One number style per chart: compact ("18.4K") for every value when the largest is big, full digits otherwise. */
export function chartNumber(max: number, format?: NumberFormat | null): (v: unknown) => string {
  const compact = Math.abs(max) >= 100_000;
  return (v: unknown) => {
    if (typeof v !== "number") return String(v ?? "");
    if (compact && format !== "percent1" && format !== "days1") return COMPACT.format(v);
    return formatValue(v, format);
  };
}

/** Column keys the analyses use, in words a manager reads. Anything unknown is turned into a sentence-case phrase. */
const KEY_WORDS: Record<string, string> = {
  activity: "Step",
  transition: "Between steps",
  variant: "Route",
  route: "Full route",
  n: "Times seen",
  pct: "Share (%)",
  count: "Count",
  cases: "In how many",
  events: "Times recorded",
  resource: "Who",
  role: "Role",
  period: "Period",
  bucket: "Duration",
  days: "Days",
  q: "",
  name: "",
};

export function humanizeKey(key: string): string {
  if (key in KEY_WORDS) return KEY_WORDS[key]!;
  const words = key.replace(/[_.]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim().toLowerCase();
  return words ? words[0]!.toUpperCase() + words.slice(1) : key;
}

/** Breaks an axis label into at most `maxLines` lines of about `maxChars`, on word boundaries; the last line ends with an ellipsis if text was cut. */
export function wrapLabel(text: string, maxChars: number, maxLines = 2): string[] {
  const width = Math.max(4, Math.floor(maxChars));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  let i = 0;
  for (; i < words.length; i++) {
    const w = words[i]!;
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= width) {
      cur = next;
      continue;
    }
    if (cur) {
      lines.push(cur);
      if (lines.length === maxLines) {
        cur = "";
        break;
      }
      cur = "";
      i--; // retry this word on the next line
    } else {
      // one word longer than a line: hard cut
      lines.push(w.slice(0, width));
      if (lines.length === maxLines) break;
      words[i] = w.slice(width);
      i--;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  const consumed = lines.join(" ").replace(/…$/, "").length;
  const cut = consumed < text.replace(/\s+/g, " ").trim().length;
  if (cut && lines.length) {
    const last = lines[lines.length - 1]!;
    lines[lines.length - 1] = `${last.slice(0, Math.max(1, width - 1)).trimEnd()}…`;
  }
  return lines.length ? lines : [""];
}
