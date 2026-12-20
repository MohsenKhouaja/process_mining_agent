import { resolveBlock } from "./blocks";
import type { ToolPart } from "./wire/reducer";

const ANALYSIS: Record<string, string> = {
  overview: "Overview",
  variants: "Paths cases take",
  activity_frequency: "Activity counts",
  throughput: "Volume over time",
  durations: "How long cases take",
  bottlenecks: "Where cases wait",
  rework: "Repeated work",
  resources: "Who does the work",
};

const pick = (input: unknown, key: string): string | null => {
  const v = (input as Record<string, unknown> | null | undefined)?.[key];
  return typeof v === "string" ? v : null;
};

/** "pm4py · discover dfg · per orders": the tool name with underscores as spaces, plus the case type when given. */
export function pm4pyLabel(tool: unknown, caseType?: unknown): string {
  const t = typeof tool === "string" && tool.trim() ? tool.trim().replace(/_/g, " ") : "";
  const c = typeof caseType === "string" && caseType.trim() ? ` · per ${caseType.trim()}` : "";
  return `pm4py${t ? ` · ${t}` : ""}${c}`;
}

/** True when a tool result carries a `kind` this UI has no drawing for (a future artifact): shown as a generic step. */
export function isUnknownKind(output: unknown, known: readonly string[]): boolean {
  const k = (output as { kind?: unknown } | null | undefined)?.kind;
  return typeof k === "string" && !known.includes(k);
}

/** Plain-language label for a tool step, from its (possibly still streaming) input. */
export function stepLabel(tool: string, input: unknown): string {
  switch (tool) {
    case "get_schema":
      return "Read the dataset schema";
    case "run_sql":
      return "Queried the data";
    case "run_analysis": {
      const a = pick(input, "analysis");
      return a ? `Analysis: ${ANALYSIS[a] ?? a}` : "Running an analysis";
    }
    case "render_chart":
      return "Drew a chart";
    case "cost_model": {
      const a = pick(input, "action");
      return a === "set" ? "Updated cost assumptions" : a === "get" ? "Cost assumptions" : "Estimated the cost";
    }
    case "pm4py":
      return pm4pyLabel(pick(input, "tool"), pick(input, "case_type"));
    case "todo_write":
      return "Updated the plan";
    default:
      return tool.replace(/_/g, " ");
  }
}

/**
 * Failed steps are not shown: the model gets the error, retries or takes another route, and the user only sees the
 * work that succeeded. Covers failed calls, SQL that errored and charts that could not be drawn.
 */
export function isHiddenStep(part: ToolPart): boolean {
  if (part.state === "output-error") return true;
  if (part.state !== "output-available") return false;
  const o = part.output as { kind?: unknown; status?: unknown; block?: unknown } | null | undefined;
  if (o?.kind === "sql" && o.status === "error") return true;
  if (o?.kind === "chart") return resolveBlock(o.block).view === "error";
  return false;
}
