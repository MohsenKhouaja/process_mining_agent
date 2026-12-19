"use client";

import { useState } from "react";
import { resolveBlock } from "@/lib/blocks";
import { ChartView } from "./ChartView";
import { DataTable } from "./DataTable";
import { StatTiles } from "./StatTiles";

/** One visual from the backend. Handles ok / empty / invalid / malformed so a bad block never breaks the message. */
export function BlockCard({ raw }: { raw: unknown }) {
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
          <summary className="cursor-pointer">Why</summary>
          <p className="mt-1">{r.reason}</p>
        </details>
      </Card>
    );

  const b = r.block;
  const caption = b.spec.caption;
  return (
    <Card title={b.spec.title} actions={r.view === "chart" ? <button type="button" onClick={() => setShowTable((s) => !s)} aria-pressed={showTable} className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">{showTable ? "Show chart" : "View as table"}</button> : null}>
      {r.view === "stat" && <StatTiles block={b} />}
      {r.view === "table" && <DataTable block={b} />}
      {r.view === "chart" && !showTable && <ChartView block={b} />}
      {r.view === "chart" && showTable && (
        <DataTable
          block={b}
          columns={[{ key: b.spec.xKey ?? "", label: b.spec.xKey ?? "" }, ...(b.spec.series ?? []).map((s) => ({ key: s.key, label: s.label, format: s.format })), ...Object.keys(b.data[0] ?? {}).filter((k) => k !== b.spec.xKey && !(b.spec.series ?? []).some((s) => s.key === k)).map((k) => ({ key: k, label: k }))]}
        />
      )}
      {r.view !== "table" && b.overflow && (
        <p className="mt-2 text-xs text-muted-foreground">
          Showing top {b.overflow.shown} of {b.overflow.total.toLocaleString("en-US")}
          {b.overflow.totalIsLowerBound ? "+" : ""}. Omitted rows aren&apos;t missing data.
        </p>
      )}
      {caption && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{caption}</p>}
    </Card>
  );
}

function Card({ title, children, actions, tone }: { title: string; children: React.ReactNode; actions?: React.ReactNode; tone?: "error" }) {
  return (
    <figure className={`rounded-xl border bg-card p-4 shadow-xs ${tone === "error" ? "border-destructive/40" : ""}`}>
      <figcaption className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-[0.95rem] font-semibold leading-snug">{title}</h3>
        {actions}
      </figcaption>
      {children}
    </figure>
  );
}

export function BlockSkeleton({ label, status }: { label: string; status?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4" role="status" aria-live="polite">
      <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
        <span className="size-2 animate-pulse rounded-full bg-primary" aria-hidden />
        <span>{status ?? label}</span>
      </div>
      <div className="space-y-2" aria-hidden>
        {[72, 54, 88, 40].map((w, i) => (
          <div key={i} className="h-5 animate-pulse rounded bg-muted" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}
