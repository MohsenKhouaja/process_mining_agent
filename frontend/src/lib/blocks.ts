import { humanizeKey } from "./format";
import { ChartBlock, ChartType } from "./wire/schema";

export type Resolved =
  | { view: "chart" | "stat" | "table"; block: ChartBlock }
  | { view: "empty"; title: string; reason: string }
  | { view: "error"; title: string; reason: string };

const titleOf = (raw: unknown): string => {
  const t = (raw as { spec?: { title?: unknown } } | null)?.spec?.title;
  return typeof t === "string" && t ? t : "Chart";
};

/** Decides how a block from the wire is drawn (API_CONTRACT §4.4). Never throws; a bad block becomes an error card. */
export function resolveBlock(raw: unknown): Resolved {
  const title = titleOf(raw);
  // an unknown chart type falls back to a table when there are rows (#9: table is the fallback)
  const rawType = (raw as { spec?: { type?: unknown } } | null)?.spec?.type;
  if (typeof rawType === "string" && !ChartType.safeParse(rawType).success) {
    const rows = (raw as { data?: unknown } | null)?.data;
    if (Array.isArray(rows) && rows.length > 0 && typeof rows[0] === "object") {
      const patched = { ...(raw as object), spec: { ...(raw as { spec: object }).spec, type: "table", columns: Object.keys(rows[0] as object).slice(0, 8).map((k) => ({ key: k, label: humanizeKey(k) })) } };
      const p = ChartBlock.safeParse(patched);
      if (p.success) return { view: "table", block: p.data };
    }
    return { view: "error", title, reason: `Unknown chart type "${rawType}".` };
  }
  const parsed = ChartBlock.safeParse(raw);
  if (!parsed.success) return { view: "error", title, reason: "The chart description didn't match what the interface expects." };
  const b = parsed.data;
  if (b.status === "invalid") return { view: "error", title: b.spec.title, reason: b.invalidReason ?? "The chart doesn't match the data." };
  if (b.status === "empty" || b.data.length === 0) return { view: "empty", title: b.spec.title, reason: b.emptyReason ?? "Nothing to show for this question." };
  if (b.spec.type === "stat") return { view: "stat", block: b };
  if (b.spec.type === "table") return { view: "table", block: b };
  const keys = (b.spec.series ?? []).map((s) => s.key);
  const row = b.data[0]!;
  if (!b.spec.xKey || keys.length === 0 || !(b.spec.xKey in row) || keys.some((k) => !(k in row)))
    return { view: "error", title: b.spec.title, reason: "A column this chart needs is missing from the data." };
  return { view: "chart", block: b };
}
