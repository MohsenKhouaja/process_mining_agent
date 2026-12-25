"use client";

import { useCurrentTurn } from "@/components/chat/context";
import { PixelIcon } from "@/components/pixel/PixelIcon";
import { BlockCard, BlockSkeleton } from "@/components/viz/BlockCard";
import { CostCard } from "@/components/viz/CostCard";
import { DataTable } from "@/components/viz/DataTable";
import { resolveBlock } from "@/lib/blocks";
import { humanizeKey } from "@/lib/format";
import { isHiddenStep, isUnknownKind, plainSchemaSummary, pm4pyLabel, sameLabel, stepLabel } from "@/lib/steps";
import { KNOWN_KINDS, ToolOutput } from "@/lib/wire/schema";
import type { AssistantTurn, ToolPart } from "@/lib/wire/reducer";
import { StepRow, type StepState } from "./StepRow";

function Line({ part, summary, tone, state }: { part: ToolPart; summary?: string; tone?: "error" | "ok"; state?: StepState }) {
  const turn = useCurrentTurn();
  const open = part.state === "input-streaming" || part.state === "input-available";
  const ended = !!turn && (turn.done || !!turn.error); // stopped or failed before this step came back
  return <StepRow tool={part.toolName} label={stepLabel(part.toolName, part.input)} summary={summary} tone={tone} state={state ?? (open ? (ended ? "stopped" : "running") : tone === "error" ? "error" : "done")} />;
}

const unitOf = (p: ToolPart): string | null => {
  const o = p.output as { kind?: unknown; unitLabel?: unknown } | null | undefined;
  return p.state === "output-available" && o?.kind === "analysis" && typeof o.unitLabel === "string" && o.unitLabel ? o.unitLabel : null;
};

/** The counting unit ("per item…") is said once per answer: only on the first analysis that uses it. */
function firstWithUnit(turn: AssistantTurn | null, part: ToolPart, unit: string | null): boolean {
  if (!unit || !turn) return false;
  const first = turn.parts.find((p): p is ToolPart => p.type === "tool" && unitOf(p) === unit);
  return first?.toolCallId === part.toolCallId;
}

const DETAILS = "cut-4 group bg-card";
const SUMMARY = "flex cursor-pointer list-none items-center gap-2.5 px-3.5 py-2.5 focus-visible:outline-offset-[-6px] hover:bg-secondary/50 [&::-webkit-details-marker]:hidden";

/** One tool call. Renders a step line, plus the visuals (analysis/chart/cost) or a collapsed detail (SQL, schema). */
export function ToolStep({ toolCallId }: { toolCallId: string }) {
  const turn = useCurrentTurn();
  const part = turn?.parts.find((p): p is ToolPart => p.type === "tool" && p.toolCallId === toolCallId);
  if (!part) return null;
  if (part.toolName === "todo_write") return null; // shown as the pinned checklist

  if (isHiddenStep(part)) return null; // failures stay between the model and its tools

  if (part.state !== "output-available") {
    const showSkeleton = !turn?.done && !turn?.error && (part.toolName === "run_analysis" || part.toolName === "render_chart" || part.toolName === "cost_model");
    return (
      <div className="space-y-2.5">
        <Line part={part} />
        {showSkeleton && <BlockSkeleton label={stepLabel(part.toolName, part.input)} />}
      </div>
    );
  }

  const out = ToolOutput.safeParse(part.output);
  if (!out.success && isUnknownKind(part.output, KNOWN_KINDS)) return <Line part={part} />; // a newer backend artifact: show the step, not an error
  if (!out.success) return <Line part={part} />;
  const o = out.data;

  if (o.kind === "cost" && o.whatIf)
    return (
      <div className="space-y-2.5">
        <Line part={part} />
        <CostCard output={o} toolCallId={part.toolCallId} />
      </div>
    );

  if (o.kind === "analysis" || o.kind === "cost") {
    const unit = o.kind === "analysis" ? (o.unitLabel ?? null) : null;
    const showUnit = firstWithUnit(turn, part, unit);
    const blocks = o.blocks.filter((b) => resolveBlock(b).view !== "error");
    // the card already says what this step looked at: don't announce it twice
    const repeats = blocks.length > 0 && sameLabel(stepLabel(part.toolName, part.input), blocks[0]!.spec.title);
    return (
      <div className="space-y-2.5">
        {!repeats && <Line part={part} />}
        {blocks.map((b, i) => (
          <BlockCard key={i} raw={b} unit={i === 0 && showUnit ? unit : null} />
        ))}
      </div>
    );
  }

  if (o.kind === "chart") return <BlockCard raw={o.block} />;

  if (o.kind === "sql") {
    const bad = o.status === "error";
    const n = o.total ?? o.rowCount ?? 0;
    const summary = bad ? "didn't work" : o.status === "empty" ? "no matches" : `${n.toLocaleString("en-US")} ${n === 1 ? "result" : "results"}`;
    const cols = (o.columns ?? []).map((c) => ({ key: c.key, label: humanizeKey(c.key) }));
    return (
      <details className={DETAILS}>
        <summary className={SUMMARY}>
          <PixelIcon name="open" className="size-3.5 text-[var(--rose)] transition-transform group-open:rotate-90" />
          <div className="min-w-0 flex-1">
            <Line part={part} summary={o.purpose ? `${o.purpose} · ${summary}` : summary} tone={bad ? "error" : "ok"} />
          </div>
        </summary>
        <div className="space-y-3 px-3.5 pb-5 pt-1.5 sm:px-5">
          {o.query && (
            <>
              <p className="text-sm text-muted-foreground">The exact query, for anyone who wants to check it:</p>
              <pre tabIndex={0} aria-label="The query" className="cut-3 overflow-x-auto bg-background px-[18px] py-[15px] font-mono text-[13px] leading-relaxed">{o.query}</pre>
            </>
          )}
          {bad && o.error?.hint && <p className="text-sm text-muted-foreground">{o.error.hint}</p>}
          {(o.warnings ?? []).map((w, i) => (
            <p key={i} className="text-sm text-muted-foreground">{w}</p>
          ))}
          {!bad && o.preview && o.preview.length > 0 && <DataTable columns={cols} rows={o.preview} />}
        </div>
      </details>
    );
  }

  if (o.kind === "pm4py") {
    const label = pm4pyLabel(o.tool ?? (part.input as { tool?: unknown } | null)?.tool);
    return (
      <details className={DETAILS}>
        <summary className={SUMMARY}>
          <PixelIcon name="open" className="size-3.5 text-[var(--rose)] transition-transform group-open:rotate-90" />
          <div className="min-w-0 flex-1">
            <StepRow tool="pm4py" label={label} state="done" />
          </div>
        </summary>
        <div className="space-y-2 px-3.5 pb-5 pt-1.5 sm:px-5">
          <pre tabIndex={0} aria-label="Step details" className="cut-3 max-h-72 overflow-auto whitespace-pre-wrap break-words bg-background px-[18px] py-[15px] font-mono text-[13px] leading-relaxed">
            {o.text || "(no output)"}
          </pre>
          {o.truncated && <p className="text-sm text-muted-foreground">Output shortened.</p>}
        </div>
      </details>
    );
  }

  if (o.kind === "schema") return <Line part={part} summary={o.summary ? plainSchemaSummary(o.summary) : undefined} />;
  return <Line part={part} />;
}
