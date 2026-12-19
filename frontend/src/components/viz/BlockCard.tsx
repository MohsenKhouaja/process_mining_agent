"use client";

import { useState } from "react";
import { resolveBlock } from "@/lib/blocks";
import { ChartView } from "./ChartView";
import { DataTable } from "./DataTable";
import { StatTiles } from "./StatTiles";

/** One visual from the backend. Handles ok / empty / invalid / malformed so a bad block never breaks the message. */
export function BlockCard({ raw, unit }: { raw: unknown; unit?: string | null }) {
  const r = resolveBlock(raw);
  const [showTable, setShowTable] = useState(false);

  if (r.view === "empty")
    return (
      <Card title={r.title}>
        <p className="text-sm text-muted-foreground">{r.reason}</p>
      </Card>
    );
  if (r.view === "error")
    return (
      <Card title={r.title} tone="error">
        <p className="text-sm">Couldn&apos;t draw this chart.</p>
        <details className="mt-1 text-xs text-muted-foreground">
          <summary className="cursor-pointer rounded">Why</summary>
          <p className="mt-1">{r.reason}</p>
        </details>
      </Card>
    );

  const b = r.block;
  const caption = b.spec.caption;
  const seriesCols = b.spec.series ?? [];
  return (
    <Card
      title={b.spec.title}
      unit={unit}
      actions={
        r.view === "chart" ? (
          <div role="group" aria-label="Chart or table" className="inline-flex shrink-0 rounded-md border bg-muted/60 p-0.5 text-xs">
            {(["Chart", "Table"] as const).map((v) => {
              const on = (v === "Table") === showTable;
              return (
                <button key={v} type="button" aria-pressed={on} onClick={() => setShowTable(v === "Table")} className={`rounded px-2.5 py-1 font-medium transition-colors ${on ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}>
                  {v}
                </button>
              );
            })}
          </div>
        ) : null
      }
    >
      {r.view === "stat" && <StatTiles block={b} />}
      {r.view === "table" && <DataTable block={b} />}
      {r.view === "chart" && !showTable && <ChartView block={b} />}
      {r.view === "chart" && showTable && (
        <DataTable
          block={b}
          columns={[{ key: b.spec.xKey ?? "", label: b.spec.xKey ?? "" }, ...seriesCols.map((s) => ({ key: s.key, label: s.label, format: s.format })), ...Object.keys(b.data[0] ?? {}).filter((k) => k !== b.spec.xKey && !seriesCols.some((s) => s.key === k)).map((k) => ({ key: k, label: k }))]}
        />
      )}
      {r.view !== "table" && b.overflow && (
        <p className="mt-3 text-xs text-muted-foreground">
          Showing top {b.overflow.shown} of {b.overflow.total.toLocaleString("en-US")}
          {b.overflow.totalIsLowerBound ? "+" : ""}. Omitted rows aren&apos;t missing data.
        </p>
      )}
      {caption && <p className="mt-3 border-t pt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">{caption}</p>}
    </Card>
  );
}

function Card({ title, unit, children, actions, tone }: { title: string; unit?: string | null; children: React.ReactNode; actions?: React.ReactNode; tone?: "error" }) {
  return (
    <figure className={`min-w-0 rounded-lg border bg-card shadow-xs ${tone === "error" ? "border-destructive/40" : ""}`}>
      <figcaption className="flex items-start justify-between gap-3 px-4 pb-1 pt-3.5 sm:px-5">
        <div className="min-w-0">
          <h3 className="text-[1rem] font-semibold leading-snug">{title}</h3>
          {unit && <p className="eyebrow mt-1 text-muted-foreground">{unit}</p>}
        </div>
        {actions}
      </figcaption>
      <div className="px-4 pb-4 pt-3 sm:px-5">{children}</div>
    </figure>
  );
}

export function BlockSkeleton({ label, status }: { label: string; status?: string }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-4 sm:px-5" role="status" aria-live="polite">
      <div className="mb-4 flex items-center gap-2.5 text-sm text-muted-foreground">
        <span className="dots" aria-hidden>
          <span />
          <span />
          <span />
        </span>
        <span>{status ?? label}</span>
      </div>
      <div className="space-y-2.5" aria-hidden>
        {[78, 56, 92, 44].map((w, i) => (
          <div key={i} className="h-3.5 animate-pulse rounded-sm bg-muted" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}
