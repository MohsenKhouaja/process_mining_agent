"use client";

import { useState } from "react";
import { resolveBlock } from "@/lib/blocks";
import { humanizeKey } from "@/lib/format";
import { plainEmptyReason, singleRowTiles } from "@/lib/blockview";
import type { ChartBlock } from "@/lib/wire/schema";
import { ChartView } from "./ChartView";
import { DataTable } from "./DataTable";
import { StatTiles } from "./StatTiles";

/** One visual from the backend. Handles ok / empty / invalid / malformed so a bad block never breaks the message. */
export function BlockCard({ raw, unit, currency, previous }: { raw: unknown; unit?: string | null; currency?: string | null; previous?: ChartBlock | null }) {
  const r = resolveBlock(raw);
  const [showTable, setShowTable] = useState(false);

  if (r.view === "empty")
    return (
      <Card title={r.title}>
        <p className="text-quiet">{plainEmptyReason(r.reason)}</p>
      </Card>
    );
  if (r.view === "error") return null; // a chart that can't be drawn is left out, not shown as an error

  const b = r.block;
  // a chart of one row is one or two numbers: say them as figures, not as a lone bar
  const asTiles = r.view === "chart" ? singleRowTiles(b) : null;
  const seriesCols = b.spec.series ?? [];
  const chart = r.view === "chart" && !asTiles;
  return (
    <Card
      title={b.spec.title}
      caption={b.spec.caption}
      unit={unit}
      actions={
        chart ? (
          <div role="group" aria-label="Show as chart or table" className="cut-6 inline-flex shrink-0 bg-secondary p-[3px] text-sm">
            {(["Chart", "Table"] as const).map((v) => {
              const on = (v === "Table") === showTable;
              return (
                <button key={v} type="button" aria-pressed={on} onClick={() => setShowTable(v === "Table")} className={`cut-4 h-[33px] px-[15px] font-[540] transition-colors [@media(pointer:coarse)]:h-10 ${on ? "bg-card text-foreground" : "text-quiet hover:text-foreground"}`}>
                  {v}
                </button>
              );
            })}
          </div>
        ) : null
      }
    >
      {r.view === "stat" && <StatTiles block={b} currency={currency} previous={previous} />}
      {asTiles && <StatTiles block={asTiles} currency={currency} />}
      {r.view === "table" && <DataTable block={b} />}
      {chart && !showTable && <ChartView block={b} />}
      {chart && showTable && (
        <DataTable
          block={b}
          columns={[
            { key: b.spec.xKey ?? "", label: humanizeKey(b.spec.xKey ?? "") },
            ...seriesCols.map((s) => ({ key: s.key, label: s.label, format: s.format })),
            ...Object.keys(b.data[0] ?? {})
              .filter((k) => k !== b.spec.xKey && !seriesCols.some((s) => s.key === k))
              .map((k) => ({ key: k, label: humanizeKey(k) })),
          ]}
        />
      )}
    </Card>
  );
}

function Card({ title, caption, unit, children, actions }: { title: string; caption?: string | null; unit?: string | null; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <figure className="cut-6 min-w-0 bg-card">
      <figcaption className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2.5 px-5 pb-1 pt-[18px] sm:px-[26px] sm:pt-[22px]">
        <div className="min-w-[12rem] flex-1">
          <h3 className="text-xl font-[560] leading-tight tracking-[-0.032em]">{title}</h3>
          {caption && <p className="mt-1 max-w-[36rem] text-[15px] leading-snug text-muted-foreground">{caption}</p>}
          {unit && <p className="mt-1 text-[15px] leading-snug text-muted-foreground">Counted {unit.replace(/^per\b/i, "per")}</p>}
        </div>
        {actions}
      </figcaption>
      <div className="px-5 pb-5 pt-3 sm:px-[26px]">{children}</div>
    </figure>
  );
}

/** A still placeholder while a visual is computed (the step line above already spins; this doesn't add more motion). */
export function BlockSkeleton({ label }: { label: string }) {
  return (
    <div className="cut-6 bg-card px-5 py-[18px] sm:px-[26px]" aria-hidden>
      <p className="mb-3.5 text-[15px] text-muted-foreground">{label}…</p>
      <div className="space-y-2.5">
        {[78, 56, 92, 44].map((w, i) => (
          <div key={i} className="cut-2 h-3 bg-secondary" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}
