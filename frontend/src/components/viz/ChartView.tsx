"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { formatTick, formatValue } from "@/lib/format";
import type { ChartBlock, NumberFormat, Row } from "@/lib/wire/schema";

const color = (i: number) => `var(--chart-${(i % 5) + 1})`;
const AXIS = { stroke: "var(--muted-foreground)", fontSize: 12 } as const;

type SeriesDef = { key: string; label: string; format?: NumberFormat | null };

function Tip({ active, payload, label, series }: { active?: boolean; payload?: { dataKey?: string | number; value?: unknown; color?: string; payload?: Row }[]; label?: string | number; series: SeriesDef[] }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  const extras = row ? Object.entries(row).filter(([k]) => k !== String(payload[0]?.dataKey) && !series.some((s) => s.key === k)) : [];
  return (
    <div className="max-w-[320px] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="mb-1 font-medium">{String(label ?? "")}</div>
      {payload.map((p) => {
        const s = series.find((x) => x.key === p.dataKey);
        return (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <i className="inline-block size-2 rounded-[2px]" style={{ background: p.color }} />
              {s?.label ?? String(p.dataKey)}
            </span>
            <span className="font-mono tabular-nums">{formatValue(p.value as number | string | null, s?.format)}</span>
          </div>
        );
      })}
      {extras.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 text-muted-foreground">
          <span>{k}</span>
          <span className="font-mono tabular-nums">{formatValue(v)}</span>
        </div>
      ))}
    </div>
  );
}

export function ChartView({ block }: { block: ChartBlock }) {
  const { spec, data } = block;
  const xKey = spec.xKey ?? "";
  const series: SeriesDef[] = (spec.series ?? []).slice(0, 5);
  const config: ChartConfig = Object.fromEntries(series.map((s, i) => [s.key, { label: s.label, color: color(i) }]));
  const multi = series.length > 1;
  const f0 = series[0]?.format;
  const tip = <Tip series={series} />;
  const legend = multi ? <Legend verticalAlign="top" align="left" wrapperStyle={{ fontSize: 12, paddingBottom: 8 }} iconType="square" iconSize={9} /> : null;
  const grid = <CartesianGrid vertical={false} stroke="var(--chart-grid)" />;

  if (spec.type === "hbar") {
    const h = Math.max(160, data.length * (multi ? 38 : 30) + 36);
    return (
      <ChartContainer config={config} className="w-full" style={{ height: h, aspectRatio: "auto" }}>
        <BarChart data={data} layout="vertical" margin={{ left: 4, right: 52, top: 4, bottom: 4 }} barCategoryGap={multi ? "22%" : "28%"}>
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" tickLine={false} axisLine={false} {...AXIS} tickFormatter={(v: number) => formatTick(v, f0)} />
          <YAxis type="category" dataKey={xKey} width={190} tickLine={false} axisLine={false} {...AXIS} tickFormatter={(v: string) => formatTick(v)} interval={0} />
          <Tooltip content={tip} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
          {legend}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={color(i)} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
              {!multi && <LabelList dataKey={s.key} position="right" className="fill-foreground" fontSize={11} formatter={(v: unknown) => formatTick(v as number, s.format)} />}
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
    const crowded = data.length > 7;
    return (
      <ChartContainer config={config} className="w-full" style={{ height: crowded ? 300 : 260, aspectRatio: "auto" }}>
        <BarChart data={data} stackOffset={pct ? "expand" : undefined} margin={{ left: 0, right: 8, top: 8, bottom: crowded ? 36 : 4 }} barCategoryGap={hist ? "4%" : "24%"}>
          {grid}
          <XAxis dataKey={xKey} tickLine={false} axisLine={false} {...AXIS} interval={0} angle={crowded ? -30 : 0} textAnchor={crowded ? "end" : "middle"} height={crowded ? 70 : 30} tickFormatter={(v: string) => formatTick(v)} />
          <YAxis tickLine={false} axisLine={false} width={52} {...AXIS} tickFormatter={(v: number) => (pct ? `${Math.round(v * 100)}%` : formatTick(v, f0))} />
          <Tooltip content={tip} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
          {legend}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={color(i)} stackId={stacked ? "s" : undefined} radius={stacked ? 0 : [4, 4, 0, 0]} maxBarSize={hist ? 60 : 38} isAnimationActive={false} stroke={stacked ? "var(--card)" : undefined} strokeWidth={stacked ? 2 : 0}>
              {!multi && !hist && data.length <= 8 && <LabelList dataKey={s.key} position="top" className="fill-foreground" fontSize={11} formatter={(v: unknown) => formatTick(v as number, s.format)} />}
              {!multi && data.map((_, k) => <Cell key={k} fill={color(i)} />)}
            </Bar>
          ))}
        </BarChart>
      </ChartContainer>
    );
  }

  if (spec.type === "area") {
    return (
      <ChartContainer config={config} className="w-full" style={{ height: 260, aspectRatio: "auto" }}>
        <AreaChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 4 }}>
          {grid}
          <XAxis dataKey={xKey} tickLine={false} axisLine={false} minTickGap={32} {...AXIS} />
          <YAxis tickLine={false} axisLine={false} width={52} {...AXIS} tickFormatter={(v: number) => formatTick(v, f0)} />
          <Tooltip content={tip} />
          {legend}
          {series.map((s, i) => (
            <Area key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={color(i)} strokeWidth={2} fill={color(i)} fillOpacity={0.16} dot={false} activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ChartContainer>
    );
  }

  // line
  return (
    <ChartContainer config={config} className="w-full" style={{ height: 260, aspectRatio: "auto" }}>
      <LineChart data={data} margin={{ left: 0, right: 16, top: 8, bottom: 4 }}>
        {grid}
        <XAxis dataKey={xKey} tickLine={false} axisLine={false} minTickGap={24} {...AXIS} />
        <YAxis tickLine={false} axisLine={false} width={52} {...AXIS} tickFormatter={(v: number) => formatTick(v, f0)} />
        <Tooltip content={tip} />
        {legend}
        {series.map((s, i) => (
          <Line key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={color(i)} strokeWidth={2} dot={data.length <= 12 ? { r: 3.5, stroke: "var(--card)", strokeWidth: 2, fill: color(i) } : false} activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }} isAnimationActive={false} />
        ))}
      </LineChart>
    </ChartContainer>
  );
}
