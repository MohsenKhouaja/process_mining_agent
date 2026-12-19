"use client";

import { AlertTriangle, Check, Database, FileSearch, LineChart, ListChecks, Loader2, Wrench, Calculator } from "lucide-react";
import { useCurrentTurn } from "@/components/chat/context";
import { BlockCard, BlockSkeleton } from "@/components/viz/BlockCard";
import { DataTable } from "@/components/viz/DataTable";
import { stepLabel } from "@/lib/steps";
import { ToolOutput } from "@/lib/wire/schema";
import type { ToolPart } from "@/lib/wire/reducer";

const ICON = { get_schema: FileSearch, run_sql: Database, run_analysis: LineChart, render_chart: LineChart, cost_model: Calculator, todo_write: ListChecks } as const;

function StepLine({ part, summary, tone }: { part: ToolPart; summary?: string; tone?: "error" | "ok" }) {
  const Icon = ICON[part.toolName as keyof typeof ICON] ?? Wrench;
  const running = part.state === "input-streaming" || part.state === "input-available";
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="font-medium text-foreground/80">{stepLabel(part.toolName, part.input)}</span>
      {summary && <span className={tone === "error" ? "text-destructive" : ""}>· {summary}</span>}
      <span className="ml-auto shrink-0" aria-live="polite">
        {running ? <Loader2 className="size-4 animate-spin" aria-label="Working" /> : tone === "error" ? <AlertTriangle className="size-4 text-destructive" aria-label="Failed" /> : <Check className="size-4 text-good" aria-label="Done" />}
      </span>
    </div>
  );
}

/** One tool call. Renders a step line, plus the visuals (analysis/chart/cost) or a collapsed detail (SQL, schema). */
export function ToolStep({ toolCallId }: { toolCallId: string }) {
  const turn = useCurrentTurn();
  const part = turn?.parts.find((p): p is ToolPart => p.type === "tool" && p.toolCallId === toolCallId);
  if (!part) return null;
  if (part.toolName === "todo_write") return null; // shown as the pinned checklist

  if (part.state === "output-error")
    return (
      <div className="rounded-lg border border-destructive/30 px-3 py-2">
        <StepLine part={part} summary="Tool failed" tone="error" />
        <p className="mt-1 text-xs text-muted-foreground">{part.errorText}</p>
      </div>
    );

  if (part.state !== "output-available") {
    const showSkeleton = part.toolName === "run_analysis" || part.toolName === "render_chart" || part.toolName === "cost_model";
    return (
      <div className="space-y-2">
        <StepLine part={part} summary={part.status} />
        {showSkeleton && <BlockSkeleton label={stepLabel(part.toolName, part.input)} status={part.status} />}
      </div>
    );
  }

  const out = ToolOutput.safeParse(part.output);
  if (!out.success)
    return (
      <div className="rounded-lg border border-destructive/30 px-3 py-2">
        <StepLine part={part} summary="Unreadable result" tone="error" />
      </div>
    );
  const o = out.data;

  if (o.kind === "analysis" || o.kind === "cost")
    return (
      <div className="space-y-3">
        <StepLine part={part} summary={o.kind === "analysis" ? [o.unitLabel, o.engine && o.engine !== "sql" ? o.engine : null].filter(Boolean).join(" · ") : undefined} />
        {o.blocks.map((b, i) => (
          <BlockCard key={i} raw={b} />
        ))}
      </div>
    );

  if (o.kind === "chart")
    return (
      <div className="space-y-2">
        <BlockCard raw={o.block} />
      </div>
    );

  if (o.kind === "sql") {
    const bad = o.status === "error";
    const summary = bad ? `Error: ${o.error?.message?.split("\n")[0] ?? "query failed"}` : o.status === "empty" ? "0 rows" : `${(o.total ?? o.rowCount ?? 0).toLocaleString("en-US")} rows`;
    const cols = (o.columns ?? []).map((c) => ({ key: c.key, label: c.key }));
    return (
      <details className="group rounded-lg border px-3 py-2">
        <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <StepLine part={part} summary={`${o.purpose ?? "Ran a query"} · ${summary}`} tone={bad ? "error" : "ok"} />
        </summary>
        <div className="mt-3 space-y-3">
          {o.query && <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">{o.query}</pre>}
          {bad && o.error?.hint && <p className="text-xs text-muted-foreground">{o.error.hint}</p>}
          {(o.warnings ?? []).map((w, i) => (
            <p key={i} className="text-xs text-muted-foreground">{w}</p>
          ))}
          {!bad && o.preview && o.preview.length > 0 && <DataTable columns={cols} rows={o.preview} />}
        </div>
      </details>
    );
  }

  if (o.kind === "schema") return <StepLine part={part} summary={o.summary ?? undefined} />;
  return <StepLine part={part} />;
}
