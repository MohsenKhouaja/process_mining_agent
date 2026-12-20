"use client";

import { useState } from "react";
import { fetchResult } from "@/lib/api";
import { formatValue } from "@/lib/format";
import { useThreadId } from "@/components/chat/context";
import type { ChartBlock, NumberFormat, Row } from "@/lib/wire/schema";

type Col = { key: string; label: string; format?: NumberFormat | null };

export function DataTable({ block, columns: given, rows: givenRows }: { block?: ChartBlock; columns?: Col[]; rows?: Row[] }) {
  const threadId = useThreadId();
  const [all, setAll] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rows = all ?? givenRows ?? block?.data ?? [];
  const columns: Col[] = given ?? block?.spec.columns ?? Object.keys(rows[0] ?? {}).map((k) => ({ key: k, label: k }));
  const ov = block?.overflow;
  const canExpand = !!block && !!ov && !all && !!threadId;

  return (
    <div>
      <div className="max-h-[22rem] overflow-auto rounded-md border" tabIndex={0} role="region" aria-label="Table, scrollable">
        <table className="w-full min-w-max text-left text-[0.8125rem]">
          <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
            <tr>
              {columns.map((c, ci) => (
                <th key={c.key} scope="col" className={`px-3 py-2 font-medium ${rows.some((r) => typeof r[c.key] === "number") && ci > 0 ? "text-right" : ""}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t transition-colors hover:bg-muted/50">
                {columns.map((c) => (
                  <td key={c.key} className={typeof r[c.key] === "number" ? "font-num px-3 py-1.5 text-right" : "px-3 py-1.5"}>
                    {formatValue(r[c.key], c.format)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(ov || err) && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {ov && !all && (
            <span>
              Showing {ov.shown} of {ov.total.toLocaleString("en-US")}
              {ov.totalIsLowerBound ? "+" : ""}.
            </span>
          )}
          {canExpand && (
            <button
              type="button"
              className="rounded-md border bg-card px-2.5 py-1 text-foreground transition-colors hover:bg-muted"
              onClick={() =>
                fetchResult(threadId!, block!.spec.resultId, 1024)
                  .then((p) => setAll(p.rows))
                  .catch(() => setErr("Couldn't load the other rows. They may have expired."))
              }
            >
              Show all rows
            </button>
          )}
          {err && <span role="alert" className="text-destructive">{err}</span>}
        </p>
      )}
    </div>
  );
}
