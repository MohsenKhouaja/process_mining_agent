import { AlertTriangle } from "lucide-react";
import { PixelIcon, type PixelIconName } from "@/components/pixel/PixelIcon";
import { cn } from "@/lib/utils";

const ICON: Record<string, PixelIconName> = { get_schema: "search", run_sql: "data", run_analysis: "chart", render_chart: "chart", cost_model: "calc", pm4py: "chart" };

export type StepState = "running" | "done" | "error" | "stopped";

/** One compact line of the assistant's work: tool icon, plain-language label, optional summary, status at the right. */
export function StepRow({ tool, label, summary, state, tone, className }: { tool: string; label: string; summary?: string; state: StepState; tone?: "error" | "ok"; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-[11px] text-[15px] leading-snug", className)}>
      <span className="cut-3 grid size-[30px] shrink-0 place-items-center bg-secondary text-primary">
        <PixelIcon name={ICON[tool] ?? "search"} className="size-4" />
      </span>
      <span className="min-w-0 flex-1 max-sm:py-0.5 sm:truncate">
        <span className="font-[560] text-foreground">{label}</span>
        {summary && <span className={cn("text-sm max-sm:block sm:ml-2", tone === "error" ? "text-destructive" : "text-muted-foreground")}>{summary}</span>}
      </span>
      {/* no live region per step: the answer announces itself once (Thread) instead of "Done" fifteen times */}
      <span className="shrink-0">
        {state === "running" ? (
          <span role="img" aria-label="Working" className="px-ring block size-[18px]" />
        ) : state === "stopped" ? (
          <PixelIcon name="todo" label="Not finished" className="size-4 text-[var(--rose)]" />
        ) : state === "error" ? (
          <AlertTriangle className="size-4 text-destructive" aria-label="Failed" />
        ) : (
          <PixelIcon name="check" label="Done" className="size-4 text-good" />
        )}
      </span>
    </div>
  );
}
