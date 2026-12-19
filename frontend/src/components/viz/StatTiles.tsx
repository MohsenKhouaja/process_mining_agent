import { formatValue } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ChartBlock } from "@/lib/wire/schema";

const LINE_LABEL = { labor: "Labor", cash: "Cash", count: "Count", time: "Time" } as const;
// Left rule colour = which lever the number belongs to. Labor and cash are never added together.
const LINE_RULE = { labor: "border-l-chart-1", cash: "border-l-chart-3", count: "border-l-muted-foreground/50", time: "border-l-chart-2" } as const;

export function StatTiles({ block, className }: { block: ChartBlock; className?: string }) {
  const row = block.data[0] ?? {};
  const tiles = block.spec.tiles ?? [];
  return (
    <dl className={cn("grid gap-x-6 gap-y-5", className ?? (tiles.length >= 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"))}>
      {tiles.map((t) => (
        <div key={t.valueKey} className={cn("min-w-0 border-l-2 pl-3.5", t.line ? LINE_RULE[t.line] : "border-l-border")}>
          <dt className="text-[0.8125rem] leading-snug text-muted-foreground">
            {t.label}
            {t.line && <span className="sr-only"> ({LINE_LABEL[t.line]})</span>}
          </dt>
          <dd className="font-num mt-1 font-heading text-[1.625rem] font-semibold leading-none tracking-tight [overflow-wrap:anywhere]">
            {formatValue(row[t.valueKey], t.format)}
            {t.unit && <span className="ml-1 font-sans text-sm font-normal tracking-normal text-muted-foreground">{t.unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
