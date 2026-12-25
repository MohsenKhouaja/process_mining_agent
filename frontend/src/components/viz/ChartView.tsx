"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { chartNumber, formatTick, formatValue } from "@/lib/format";
import type { ChartBlock, NumberFormat, Row } from "@/lib/wire/schema";

/** Several series: the categorical slots. One series: quiet slate bars, with clay only on the leak. */
const color = (i: number) => `var(--chart-${(i % 5) + 1})`;
const QUIET = "var(--chart-ink)";
const LEAK = "var(--signal)";
const AXIS = { stroke: "var(--muted-foreground)", fontSize: 12 } as const;

/**
 * Clay means "this is where it leaks". On a single-series chart of time (waits, durations) the longest bar is the
 * leak; on counts (how often, how many) nothing is, so every bar stays quiet.
 */
const leakIndex = (data: Row[], key: string, format?: NumberFormat | null): number => {
  if (format !== "days1") return -1;
  let best = -1;
  data.forEach((r, i) => {
    const v = r[key];
    if (typeof v === "number" && (best < 0 || v > (data[best]![key] as number))) best = i;
  });
  return best;
};

/** Extra columns a reader can use, in words; any other column stays out of tooltips. */
const EXTRA: Record<string, (v: string | number) => string> = {
  route: (v) => String(v),
  n: (v) => `seen ${formatValue(v, "integer")} times`,
  pct: (v) => `${formatValue(v, "percent1")} of all`,
  cases: (v) => `in ${formatValue(v, "integer")}`,
};
const extrasOf = (row: Row, skip: string[]) =>
  Object.entries(row).flatMap(([k, v]) => (skip.includes(k) || v === null || !(k in EXTRA) ? [] : [{ key: k, text: EXTRA[k]!(v) }]));

/** Width of the chart's box, so the layout can follow it. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(560);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

type SeriesDef = { key: string; label: string; format?: NumberFormat | null };

function Tip({ active, payload, label, series, xKey }: { active?: boolean; payload?: { dataKey?: string | number; value?: unknown; color?: string; payload?: Row }[]; label?: string | number; series: SeriesDef[]; xKey: string }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  const extras = row ? extrasOf(row, [xKey, ...series.map((s) => s.key)]) : [];
  return (
    <div className="drop-shadow-[0_6px_12px_rgb(31_42_50/0.18)]">
    <div className="cut-4 max-w-[300px] bg-popover px-4 py-3 text-[13px] text-popover-foreground">
      <div className="mb-1 font-medium">{String(label ?? "")}</div>
      {payload.map((p) => {
        const s = series.find((x) => x.key === p.dataKey);
        if (!s) return null;
        return (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <i className="inline-block size-2" style={{ background: p.color }} />
              {s.label}
            </span>
            <span className="font-num">{formatValue(p.value as number | string | null, s.format)}</span>
          </div>
        );
      })}
      {extras.map((e) => (
        <div key={e.key} className="mt-0.5 text-muted-foreground">
          {e.text}
        </div>
      ))}
    </div>
    </div>
  );
}

/** A point on a line: a square block with a card-coloured edge. */
function Block({ cx, cy, fill }: { cx?: number; cy?: number; fill: string }) {
  if (typeof cx !== "number" || typeof cy !== "number") return <g />;
  return <rect x={Math.round(cx) - 5} y={Math.round(cy) - 5} width={10} height={10} fill={fill} stroke="var(--card)" strokeWidth={2} shapeRendering="crispEdges" />;
}

/** A recharts bar in the pixel style: the flat colour with a light checker over it. */
const checkered = (id: string) =>
  function PixelBar({ x = 0, y = 0, width = 0, height = 0, fill, stroke, strokeWidth }: { x?: number; y?: number; width?: number; height?: number; fill?: string; stroke?: string; strokeWidth?: number | string }) {
    const box = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.max(0, Math.round(height)), shapeRendering: "crispEdges" as const };
    return (
      <g>
        <rect {...box} fill={fill} />
        <rect {...box} fill={`url(#${id})`} stroke={stroke} strokeWidth={strokeWidth} />
      </g>
    );
  };
const Checker = ({ id }: { id: string }) => (
  <defs>
    <pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse">
      <path d="M3 0h3v3h-3zM0 3h3v3h-3z" fill="#fff" fillOpacity={0.3} />
    </pattern>
  </defs>
);

/** Legend in series order, text in ink (colour only on the swatch). */
function Legend({ series }: { series: SeriesDef[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-foreground">
      {series.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <i className="inline-block size-2.5" style={{ background: color(i) }} aria-hidden />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * A ranked list with full labels: one bar per row, the label in its own column on wide cards and on its own line on
 * narrow ones, so long names ("place order → confirm order…") are never cut to look alike.
 */
function BarList({ block, width }: { block: ChartBlock; width: number }) {
  const { spec, data } = block;
  const xKey = spec.xKey ?? "";
  const s = spec.series![0]!;
  const nums = data.map((r) => (typeof r[s.key] === "number" ? (r[s.key] as number) : 0));
  const max = Math.max(0, ...nums);
  const fmt = chartNumber(max, s.format);
  const leak = leakIndex(data, s.key, s.format);
  const wide = width >= 560;
  return (
    <ol className="space-y-2.5" aria-label={spec.title}>
      {data.map((r, i) => {
        const extras = extrasOf(r, [xKey, s.key]);
        const route = extras.find((e) => e.key === "route");
        const notes = extras.filter((e) => e.key !== "route");
        const share = max > 0 ? Math.max(0.015, nums[i]! / max) : 0;
        return (
          <li key={i} className={wide ? "grid grid-cols-[minmax(0,38%)_1fr] items-center gap-x-4" : "grid gap-1"}>
            <div className="min-w-0 text-[15px] leading-snug">
              <span className={i === leak ? "font-[560] text-foreground" : "text-foreground"}>{String(r[xKey] ?? "")}</span>
              {route && <span className="block truncate text-sm text-muted-foreground" title={route.text}>{route.text}</span>}
            </div>
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="min-w-0 flex-1">
                <i className="px-bar" style={{ width: `${share * 100}%`, "--bar": i === leak ? LEAK : QUIET } as React.CSSProperties} />
              </span>
              <span className="font-num w-[4.75rem] shrink-0 text-right text-[15px] text-quiet">
                {fmt(r[s.key])}
                {notes.length > 0 && <span className="sr-only">, {notes.map((n) => n.text).join(", ")}</span>}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function ChartView({ block }: { block: ChartBlock }) {
  const [ref, width] = useWidth();
  const series = block.spec.series ?? [];
  return (
    <div ref={ref} className="w-full min-w-0">
      {series.length > 1 && <Legend series={series.slice(0, 5)} />}
      {block.spec.type === "hbar" && series.length === 1 ? <BarList block={block} width={width} /> : <Plot block={block} width={width} />}
    </div>
  );
}

function Plot({ block, width }: { block: ChartBlock; width: number }) {
  const { spec, data } = block;
  const checker = `px${useId().replace(/[^\w-]/g, "")}`;
  const bar = useMemo(() => checkered(checker), [checker]);
  const xKey = spec.xKey ?? "";
  const series: SeriesDef[] = (spec.series ?? []).slice(0, 5);
  const multi = series.length > 1;
  const fill = (i: number) => (multi ? color(i) : QUIET);
  const config: ChartConfig = Object.fromEntries(series.map((s, i) => [s.key, { label: s.label, color: fill(i) }]));
  const f0 = series[0]?.format;
  const max = Math.max(0, ...data.flatMap((r) => series.map((s) => (typeof r[s.key] === "number" ? (r[s.key] as number) : 0))));
  const fmt0 = chartNumber(max, f0);
  const tip = <Tip series={series} xKey={xKey} />;
  const grid = <CartesianGrid vertical={false} stroke="var(--chart-grid)" />;

  if (spec.type === "hbar") {
    // several series side by side: keep recharts, label column sized to the card
    const labelW = Math.min(210, Math.max(104, Math.round(width * 0.38)));
    const h = Math.max(150, data.length * 46 + 16);
    return (
      <ChartContainer config={config} className="w-full" style={{ height: h, aspectRatio: "auto" }}>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 58, top: 0, bottom: 0 }} barCategoryGap="20%">
          <Checker id={checker} />
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" hide domain={[0, "dataMax"]} />
          <YAxis type="category" dataKey={xKey} width={labelW} tickLine={false} axisLine={false} {...AXIS} interval={0} tickFormatter={(v: string) => formatTick(v)} />
          <Tooltip content={tip} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={fill(i)} shape={bar} maxBarSize={15} isAnimationActive={false}>
              <LabelList dataKey={s.key} position="right" className="fill-foreground font-num" fontSize={11.5} formatter={(v: unknown) => fmt0(v)} />
            </Bar>
          ))}
        </BarChart>
      </ChartContainer>
    );
  }

  if (spec.type === "bar" || spec.type === "grouped-bar" || spec.type === "stacked-bar" || spec.type === "histogram") {
    const stacked = spec.type === "stacked-bar";
    const pct = stacked && spec.stack === "percent";
    const hist = spec.type === "histogram";
    const crowded = !hist && data.length > 7 && width < 40 * data.length;
    const hDense = hist && width < 46 * data.length;
    const leak = multi || hist ? -1 : leakIndex(data, series[0]?.key ?? "", f0);
    return (
      <ChartContainer config={config} className="w-full" style={{ height: crowded ? 290 : 240, aspectRatio: "auto" }}>
        <BarChart data={data} stackOffset={pct ? "expand" : undefined} margin={{ left: 0, right: 8, top: 14, bottom: crowded ? 36 : 4 }} barCategoryGap={hist ? "4%" : "24%"}>
          <Checker id={checker} />
          {grid}
          <XAxis dataKey={xKey} tickLine={false} axisLine={false} {...AXIS} interval={hDense ? "preserveStartEnd" : 0} minTickGap={4} angle={crowded ? -30 : 0} textAnchor={crowded ? "end" : "middle"} height={crowded ? 70 : 30} tickFormatter={(v: string) => formatTick(v)} />
          <YAxis tickLine={false} axisLine={false} width={48} {...AXIS} tickFormatter={(v: number) => (pct ? `${Math.round(v * 100)}%` : fmt0(v))} />
          <Tooltip content={tip} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={fill(i)} stackId={stacked ? "s" : undefined} shape={bar} maxBarSize={hist ? 60 : 38} isAnimationActive={false} stroke={stacked ? "var(--card)" : undefined} strokeWidth={stacked ? 2 : 0}>
              {!multi && !hist && data.length <= 8 && <LabelList dataKey={s.key} position="top" className="fill-foreground font-num" fontSize={11} formatter={(v: unknown) => fmt0(v)} />}
              {!multi && leak >= 0 && data.map((_, k) => <Cell key={k} fill={k === leak ? LEAK : QUIET} />)}
            </Bar>
          ))}
        </BarChart>
      </ChartContainer>
    );
  }

  if (spec.type === "area") {
    return (
      <ChartContainer config={config} className="w-full" style={{ height: 240, aspectRatio: "auto" }}>
        <AreaChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 4 }}>
          {grid}
          <XAxis dataKey={xKey} tickLine={false} axisLine={false} minTickGap={32} {...AXIS} />
          <YAxis tickLine={false} axisLine={false} width={48} {...AXIS} tickFormatter={(v: number) => fmt0(v)} />
          <Tooltip content={tip} />
          {series.map((s, i) => (
            <Area key={s.key} dataKey={s.key} name={s.label} type="linear" stroke={multi ? color(i) : "var(--chart-ink-strong)"} strokeWidth={2} fill={multi ? color(i) : "var(--petal)"} fillOpacity={multi ? 0.16 : 0.55} dot={false} activeDot={(p: { cx?: number; cy?: number }) => <Block cx={p.cx} cy={p.cy} fill={multi ? color(i) : "var(--chart-ink-strong)"} />} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ChartContainer>
    );
  }

  // line
  return (
    <ChartContainer config={config} className="w-full" style={{ height: 240, aspectRatio: "auto" }}>
      <LineChart data={data} margin={{ left: 0, right: 16, top: 8, bottom: 4 }}>
        {grid}
        <XAxis dataKey={xKey} tickLine={false} axisLine={false} minTickGap={24} {...AXIS} />
        <YAxis tickLine={false} axisLine={false} width={48} {...AXIS} tickFormatter={(v: number) => fmt0(v)} />
        <Tooltip content={tip} />
        {series.map((s, i) => {
          const c = multi ? color(i) : "var(--chart-ink-strong)";
          return <Line key={s.key} dataKey={s.key} name={s.label} type="linear" stroke={c} strokeWidth={2} dot={data.length <= 12 ? (p) => <Block key={p.index} cx={p.cx} cy={p.cy} fill={c} /> : false} activeDot={(p: { cx?: number; cy?: number }) => <Block cx={p.cx} cy={p.cy} fill={c} />} isAnimationActive={false} />;
        })}
      </LineChart>
    </ChartContainer>
  );
}
