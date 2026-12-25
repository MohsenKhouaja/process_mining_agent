import { formatValue } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ChartBlock } from "@/lib/wire/schema";

const LINE_LABEL = { labor: "staff time", cash: "money involved", count: "count", time: "time" } as const;

/**
 * The figures of a stat block. When the block holds a saving (a `labor` tile), that saving is the hero: first, large,
 * on a warm ground, so it is never confused with the bigger "money involved" figure beside it. Labor and cash are
 * never added together. Values never wrap inside a number; they shrink with their tile instead.
 */
export function StatTiles({ block, className, currency, previous }: { block: ChartBlock; className?: string; currency?: string | null; previous?: ChartBlock | null }) {
  const row = block.data[0] ?? {};
  const before = previous?.data[0] ?? null;
  const all = block.spec.tiles ?? [];
  const hero = all.find((t) => t.line === "labor") ?? null;
  const tiles = all.filter((t) => t !== hero);
  const value = (key: string, format: typeof all[number]["format"]) => formatValue(row[key], format, currency);
  const was = (key: string, format: typeof all[number]["format"]) => {
    if (!before || before[key] === undefined || before[key] === row[key]) return null;
    return formatValue(before[key], format, currency);
  };
  return (
    <div className="space-y-2">
      {hero && (
        <div className="stat-tile cut-4 bg-signal-soft px-5 py-4">
          <p className="text-sm leading-snug text-signal-ink">
            {hero.label}
            <span className="sr-only"> ({LINE_LABEL.labor})</span>
          </p>
          <p className="stat-value stat-hero font-pixel mt-1 text-foreground">
            {value(hero.valueKey, hero.format)}
            {hero.unit && <span className="ml-1.5 font-sans text-sm font-normal tracking-normal text-muted-foreground">{hero.unit}</span>}
          </p>
          {was(hero.valueKey, hero.format) && <p className="mt-1 text-xs text-muted-foreground">was {was(hero.valueKey, hero.format)}</p>}
        </div>
      )}
      {tiles.length > 0 && (
        <dl className={cn("grid gap-2", className ?? (tiles.length >= 3 ? "grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3" : "grid-cols-1 min-[360px]:grid-cols-2"))}>
          {tiles.map((t) => (
            <div key={t.valueKey} className="stat-tile cut-4 min-w-0 bg-background px-4 py-3 sm:px-[18px]">
              <dt className="text-sm leading-snug text-muted-foreground">
                {t.label}
                {t.line && t.line !== "count" && t.line !== "time" && <span className="sr-only"> ({LINE_LABEL[t.line]})</span>}
              </dt>
              <dd className="stat-value font-pixel mt-1 text-primary">
                {value(t.valueKey, t.format)}
                {t.unit && <span className="ml-1 font-sans text-sm font-normal tracking-normal text-muted-foreground">{t.unit}</span>}
              </dd>
              {was(t.valueKey, t.format) && <dd className="mt-1 text-xs text-muted-foreground">was {was(t.valueKey, t.format)}</dd>}
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
