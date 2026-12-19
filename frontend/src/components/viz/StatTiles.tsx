import { formatValue } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ChartBlock } from "@/lib/wire/schema";

const LINE_LABEL = { labor: "Labor", cash: "Cash", count: "Count", time: "Time" } as const;
const LINE_DOT = { labor: "bg-chart-1", cash: "bg-chart-3", count: "bg-muted-foreground", time: "bg-chart-2" } as const;

export function StatTiles({ block }: { block: ChartBlock }) {
  const row = block.data[0] ?? {};
  const tiles = block.spec.tiles ?? [];
  return (
    <dl className={cn("grid gap-3", tiles.length >= 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}>
      {tiles.map((t) => (
        <div key={t.valueKey} className="rounded-lg border bg-background/60 px-4 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {t.line && <i className={cn("inline-block size-2 rounded-full", LINE_DOT[t.line])} aria-hidden />}
            <span>{t.label}</span>
            {t.line && <span className="sr-only"> ({LINE_LABEL[t.line]})</span>}
          </dt>
          <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums tracking-tight">
            {formatValue(row[t.valueKey], t.format)}
            {t.unit && <span className="ml-1 text-sm font-normal text-muted-foreground">{t.unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
