import type { NumberFormat } from "./wire/schema";

const nf = (min: number, max: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max });
const INT = nf(0, 0);
const D1 = nf(1, 1);
const D2 = nf(2, 2);
const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Formats one cell. Strings pass through; null is "(null)", per the backend's preview convention. */
export function formatValue(v: string | number | null | undefined, format?: NumberFormat | null): string {
  if (v === null || v === undefined) return "(null)";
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
      return `$${INT.format(v)}`;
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
  if (format === "currency0") return `$${COMPACT.format(v)}`;
  return Math.abs(v) >= 10_000 ? COMPACT.format(v) : formatValue(v, format === "days1" ? "decimal1" : format);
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
