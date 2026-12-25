import { resolveBlock } from "./blocks";
import type { ToolPart } from "./wire/reducer";

const ANALYSIS: Record<string, string> = {
  overview: "The big picture",
  variants: "The usual routes",
  activity_frequency: "How often each step happens",
  throughput: "Volume over time",
  durations: "How long things take",
  bottlenecks: "Where work waits",
  rework: "Steps done twice",
  resources: "Who does the work",
};

const pick = (input: unknown, key: string): string | null => {
  const v = (input as Record<string, unknown> | null | undefined)?.[key];
  return typeof v === "string" ? v : null;
};

const PM4PY: Record<string, string> = {
  discover_handover_network: "Who passes work to whom",
  abstract_sna: "Who passes work to whom",
  discover_working_together_network: "Who works together",
  discover_subcontracting_network: "Work sent out and back",
  discover_activity_based_resource_similarity: "Who does similar work",
  discover_organizational_roles: "Roles in the team",
  describe_log: "The big picture",
  describe_ocel: "The big picture",
  abstract_log_features: "The big picture",
  abstract_log_attributes: "What the records contain",
  abstract_ocel: "How things connect",
  get_variants: "The usual routes",
  abstract_variants: "The usual routes",
  filter_variants: "Focused on some routes",
  get_start_end_activities: "How work starts and ends",
  get_case_durations: "How long things take",
  filter_case_performance: "Focused on slow or fast ones",
  sample_case_ids: "Picked some examples",
  abstract_case: "Walked through an example",
  abstract_stream: "Most recent activity",
  discover_dfg: "Which steps follow which",
  abstract_dfg: "Which steps follow which",
  discover_ocdfg: "How things connect",
  abstract_ocdfg: "How things connect",
  discover_temporal_profile: "Time between steps",
  abstract_temporal_profile: "Time between steps",
  discover_declare: "Rules the process follows",
  abstract_declare: "Rules the process follows",
  discover_log_skeleton: "Rules the process follows",
  abstract_log_skeleton: "Rules the process follows",
  conformance_token_replay: "Skipped or out-of-order steps",
  conformance_alignments: "Skipped or out-of-order steps",
  filter_time_range: "Focused on a time window",
  filter_ocel_time_range: "Focused on a time window",
  filter_attribute_values: "Focused on a subset",
  filter_case_size: "Focused on a subset",
  flatten_ocel: "Focused on one kind of record",
};

/** A plain-language label for a pm4py step: what it looked at, never the tool's own name. */
export function pm4pyLabel(tool: unknown): string {
  const t = typeof tool === "string" ? tool.trim() : "";
  return PM4PY[t] ?? "Looked closer at the process";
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
      return "Checked what data is there";
    case "run_sql":
      return "Looked up the numbers";
    case "run_analysis": {
      const a = pick(input, "analysis");
      return a ? ANALYSIS[a] ?? "Looking into it" : "Looking into it";
    }
    case "render_chart":
      return "Drew a chart";
    case "cost_model": {
      const a = pick(input, "action");
      return a === "set" ? "Updated the cost estimate" : a === "get" ? "Checked the cost estimate" : "Estimated the cost";
    }
    case "pm4py":
      return pm4pyLabel(pick(input, "tool"));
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

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ym = (y: string, m: string) => `${MONTH[Number(m) - 1] ?? m} ${y}`;

/**
 * The data-check step's summary in plain words: "6 object types · 11 activities · 21,008 events · 2023-04–2024-06"
 * becomes "6 kinds of record · 11 kinds of step · 21,008 steps recorded · Apr 2023 – Jun 2024".
 */
export function plainSchemaSummary(summary: string): string {
  return summary
    .replace(/\bobject types?\b/gi, "kinds of record")
    .replace(/\bactivit(?:y|ies)\b/gi, "kinds of step")
    .replace(/\bevents?\b/gi, "steps recorded")
    .replace(/\bcase types?\b/gi, "ways to follow the work")
    .replace(/(\d{4})-(\d{2})\s*[–-]\s*(\d{4})-(\d{2})/g, (_, y1: string, m1: string, y2: string, m2: string) => `${ym(y1, m1)} – ${ym(y2, m2)}`);
}

/** Two labels name the same thing (a step line above a card with the same title). */
export const sameLabel = (a: string, b: string) => {
  const n = (x: string) => x.toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  return n(a) === n(b);
};
