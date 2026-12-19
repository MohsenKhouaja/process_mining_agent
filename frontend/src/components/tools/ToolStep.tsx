"use client";

import { ChevronRight } from "lucide-react";
import { useCurrentTurn } from "@/components/chat/context";
import { BlockCard, BlockSkeleton } from "@/components/viz/BlockCard";
import { DataTable } from "@/components/viz/DataTable";
import { isUnknownKind, pm4pyLabel, stepLabel } from "@/lib/steps";
import { KNOWN_KINDS, ToolOutput } from "@/lib/wire/schema";
import type { ToolPart } from "@/lib/wire/reducer";
import { StepRow, type StepState } from "./StepRow";

function Line({ part, summary, tone, state }: { part: ToolPart; summary?: string; tone?: "error" | "ok"; state?: StepState }) {
  const running = part.state === "input-streaming" || part.state === "input-available";
  return <StepRow tool={part.toolName} label={stepLabel(part.toolName, part.input)} summary={summary} tone={tone} state={state ?? (running ? "running" : tone === "error" ? "error" : "done")} />;
}

/** One tool call. Renders a step line, plus the visuals (analysis/chart/cost) or a collapsed detail (SQL, schema). */
export function ToolStep({ toolCallId }: { toolCallId: string }) {
  const turn = useCurrentTurn();
  const part = turn?.parts.find((p): p is ToolPart => p.type === "tool" && p.toolCallId === toolCallId);
  if (!part) return null;
  if (part.toolName === "todo_write") return null; // shown as the pinned checklist

  if (part.state === "output-error")
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5">
        <Line part={part} summary="Tool failed" tone="error" />
        {part.errorText && <p className="mt-1.5 pl-[2.125rem] text-xs text-muted-foreground">{part.errorText}</p>}
      </div>
    );

  if (part.state !== "output-available") {
    const showSkeleton = part.toolName === "run_analysis" || part.toolName === "render_chart" || part.toolName === "cost_model";
    return (
      <div className="space-y-2.5">
        <Line part={part} summary={part.status} />
        {showSkeleton && <BlockSkeleton label={stepLabel(part.toolName, part.input)} status={part.status} />}
      </div>
    );
  }

  const out = ToolOutput.safeParse(part.output);
  if (!out.success && isUnknownKind(part.output, KNOWN_KINDS)) return <Line part={part} />; // a newer backend artifact: show the step, not an error
  if (!out.success)
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5">
        <Line part={part} summary="Unreadable result" tone="error" />
      </div>
    );
  const o = out.data;

  if (o.kind === "analysis" || o.kind === "cost") {
    const unit = o.kind === "analysis" ? o.unitLabel : null;
    return (
      <div className="space-y-3">
        <Line part={part} summary={o.kind === "analysis" ? (o.engine && o.engine !== "sql" ? o.engine : undefined) : undefined} />
        {o.blocks.map((b, i) => (
          <BlockCard key={i} raw={b} unit={i === 0 ? unit : null} />
        ))}
      </div>
    );
  }

  if (o.kind === "chart") return <BlockCard raw={o.block} />;

  if (o.kind === "sql") {
    const bad = o.status === "error";
    const summary = bad ? `Error: ${o.error?.message?.split("\n")[0] ?? "query failed"}` : o.status === "empty" ? "0 rows" : `${(o.total ?? o.rowCount ?? 0).toLocaleString("en-US")} rows`;
    const cols = (o.columns ?? []).map((c) => ({ key: c.key, label: c.key }));
    return (
      <details className="group rounded-lg border bg-card/50 open:bg-card">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
          <div className="min-w-0 flex-1">
            <Line part={part} summary={`${o.purpose ?? "Ran a query"} · ${summary}`} tone={bad ? "error" : "ok"} />
          </div>
        </summary>
        <div className="space-y-3 border-t px-3 pb-3 pt-3">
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

  if (o.kind === "pm4py") {
    const label = pm4pyLabel(o.tool ?? (part.input as { tool?: unknown } | null)?.tool, o.caseType);
    return (
      <details className="group rounded-lg border bg-card/50 open:bg-card">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
          <div className="min-w-0 flex-1">
            <StepRow tool="pm4py" label={label} state="done" />
          </div>
        </summary>
        <div className="space-y-2 border-t px-3 pb-3 pt-3">
          <pre tabIndex={0} aria-label="pm4py output" className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">
            {o.text || "(no output)"}
          </pre>
          {o.truncated && <p className="text-xs text-muted-foreground">Output shortened.</p>}
        </div>
      </details>
    );
  }

  if (o.kind === "schema") return <Line part={part} summary={o.summary ?? undefined} />;
  return <Line part={part} />;
}
