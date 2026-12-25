"use client";

import { Suspense, lazy, type ReactNode } from "react";
import { LoadGuard } from "@/components/LoadGuard";
import type { ChartBlock } from "@/lib/wire/schema";

/** The chart library is the heaviest part of an answer, so it comes separately (ChatApp fetches it ahead of time). */
export const loadCharts = () => import("./ChartView");
const ChartView = lazy(() => loadCharts().then((m) => ({ default: m.ChartView })));

/** A chart, or `table` with the same figures if the chart code can't be fetched. */
export function LazyChart({ block, table }: { block: ChartBlock; table: ReactNode }) {
  return (
    <LoadGuard fallback={table}>
      <Suspense fallback={<div className="h-60" aria-hidden />}>
        <ChartView block={block} />
      </Suspense>
    </LoadGuard>
  );
}
