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
