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
    case "todo_write":
      return "Updated the plan";
    default:
      return tool.replace(/_/g, " ");
  }
}
