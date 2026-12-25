import type { ChartBlock } from "./wire/schema";

/** Empty-state reasons that are written in method notation ("n ≥ 1000000", "rows", "cases") get one plain sentence. */
export function plainEmptyReason(reason: string): string {
  if (/[≥≤<>=]|\bn\b|\bquer(y|ies)\b|\brows?\b|\bcases?\b|\btransitions?\b|\bevents?\b/i.test(reason)) return "Nothing matched this question. Try asking with a smaller threshold or a different focus.";
  return reason;
}

/**
 * A bar chart of a single row is one or two numbers drawn as lone bars. Shown as figures instead: one tile per series,
 * with each value's share of the row when the chart was a 100% stack.
 */
export function singleRowTiles(b: ChartBlock): ChartBlock | null {
  const kinds = ["bar", "grouped-bar", "stacked-bar"];
  if (b.data.length !== 1 || !kinds.includes(b.spec.type)) return null;
  const series = b.spec.series ?? [];
  if (!series.length) return null;
  const row = b.data[0]!;
  const total = series.reduce((n, s) => n + (typeof row[s.key] === "number" ? (row[s.key] as number) : 0), 0);
  const pct = b.spec.type === "stacked-bar" && b.spec.stack === "percent" && total > 0;
  const x = b.spec.xKey ? row[b.spec.xKey] : null;
  const prefix = !pct && series.length > 1 && typeof x === "string" && x ? `${x}: ` : "";
  return {
    ...b,
    spec: {
      ...b.spec,
      type: "stat",
      tiles: series.map((s) => ({
        valueKey: pct ? `${s.key}__pct` : s.key,
        label: `${prefix}${s.label}`,
        format: pct ? "percent1" : (s.format ?? "integer"),
        unit: pct && typeof row[s.key] === "number" ? `(${(row[s.key] as number).toLocaleString("en-US")})` : null,
      })),
    },
    data: [pct ? { ...row, ...Object.fromEntries(series.map((s) => [`${s.key}__pct`, typeof row[s.key] === "number" ? (100 * (row[s.key] as number)) / total : null])) } : row],
  };
}
