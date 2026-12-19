import { AlertTriangle, Calculator, Check, Cog, Database, FileSearch, LineChart, ListChecks, Loader2, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";

const ICON = { get_schema: FileSearch, run_sql: Database, run_analysis: LineChart, render_chart: LineChart, cost_model: Calculator, pm4py: Cog, todo_write: ListChecks } as const;

export type StepState = "running" | "done" | "error";

/** One compact line of the assistant's work: tool icon, plain-language label, optional summary, status at the right. */
export function StepRow({ tool, label, summary, state, tone, className }: { tool: string; label: string; summary?: string; state: StepState; tone?: "error" | "ok"; className?: string }) {
  const Icon = ICON[tool as keyof typeof ICON] ?? Wrench;
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 text-[0.8125rem]", className)}>
      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
        <Icon className="size-3.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium text-foreground">{label}</span>
        {summary && <span className={cn("ml-2", tone === "error" ? "text-destructive" : "text-muted-foreground")}>{summary}</span>}
      </span>
      <span className="shrink-0" aria-live="polite">
        {state === "running" ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Working" />
        ) : state === "error" ? (
          <AlertTriangle className="size-4 text-destructive" aria-label="Failed" />
        ) : (
          <Check className="size-4 text-good" aria-label="Done" />
        )}
      </span>
    </div>
  );
}
