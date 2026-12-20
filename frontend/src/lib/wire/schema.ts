import { z } from "zod";

/** Zod mirror of contracts/schemas (API_CONTRACT §4). Backend sends `null` for unset optionals. */
export const NumberFormat = z.enum(["integer", "decimal1", "decimal2", "percent1", "currency0", "days1", "compact"]);
export type NumberFormat = z.infer<typeof NumberFormat>;

const Col = z.object({ key: z.string(), label: z.string(), format: NumberFormat.nullish() }).strict();
const Tile = z
  .object({
    valueKey: z.string(),
    label: z.string(),
    unit: z.string().nullish(),
    format: NumberFormat.nullish(),
    line: z.enum(["labor", "cash", "count", "time"]).nullish(),
  })
  .strict();

export const ChartType = z.enum(["stat", "bar", "hbar", "grouped-bar", "stacked-bar", "area", "line", "histogram", "table"]);
export type ChartType = z.infer<typeof ChartType>;

export const ChartSpec = z
  .object({
    type: ChartType,
    title: z.string(),
    resultId: z.string(),
    caption: z.string().nullish(),
    xKey: z.string().nullish(),
    series: z.array(Col).nullish(),
    stack: z.enum(["absolute", "percent"]).nullish(),
    tiles: z.array(Tile).nullish(),
    columns: z.array(Col).nullish(),
  })
  .strict();
export type ChartSpec = z.infer<typeof ChartSpec>;

export const Cell = z.union([z.string(), z.number(), z.null()]);
export type Row = Record<string, string | number | null>;

export const ChartBlock = z.object({
  spec: ChartSpec,
  status: z.enum(["ok", "empty", "invalid"]),
  data: z.array(z.record(z.string(), Cell)),
  overflow: z.object({ shown: z.number(), total: z.number(), totalIsLowerBound: z.boolean() }).nullish(),
  emptyReason: z.string().nullish(),
  invalidReason: z.string().nullish(),
});
export type ChartBlock = z.infer<typeof ChartBlock>;

export const Todo = z.object({ id: z.string(), content: z.string(), status: z.enum(["pending", "in_progress", "completed"]) });
export type Todo = z.infer<typeof Todo>;

export const Usage = z.object({
  llmCalls: z.number(),
  toolCalls: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  costUsd: z.number(),
  limitHit: z.string().nullish(),
  model: z.string(),
});
export type Usage = z.infer<typeof Usage>;

export const SqlColumn = z.object({ key: z.string(), type: z.string() });
export const SqlError = z.object({
  kind: z.string(),
  stage: z.string().nullish(),
  errorType: z.string().nullish(),
  message: z.string(),
  line: z.number().nullish(),
  fragment: z.string().nullish(),
  hint: z.string().nullish(),
});

export const SchemaOutput = z.object({ kind: z.literal("schema"), datasetId: z.string().nullish(), summary: z.string().nullish() }).passthrough();
export const SqlOutput = z
  .object({
    kind: z.literal("sql"),
    status: z.enum(["ok", "empty", "error"]),
    purpose: z.string().nullish(),
    query: z.string().nullish(),
    resultId: z.string().nullish(),
    columns: z.array(SqlColumn).nullish(),
    rowCount: z.number().nullish(),
    total: z.number().nullish(),
    totalIsLowerBound: z.boolean().nullish(),
    preview: z.array(z.record(z.string(), Cell)).nullish(),
    warnings: z.array(z.string()).nullish(),
    elapsedMs: z.number().nullish(),
    error: SqlError.nullish(),
  })
  .passthrough();
export const AnalysisOutput = z
  .object({
    kind: z.literal("analysis"),
    analysis: z.string(),
    objectType: z.string().nullish(),
    unitLabel: z.string().nullish(),
    engine: z.string().nullish(),
    blocks: z.array(ChartBlock),
  })
  .passthrough();
export const ChartOutput = z.object({ kind: z.literal("chart"), block: ChartBlock }).passthrough();
export const WhatIfInputs = z.object({
  objectType: z.string(),
  automateActivities: z.array(z.string()),
  exceptionRate: z.number(),
  currency: z.string(),
  activities: z.array(z.object({ name: z.string(), minutes: z.number(), role: z.string() })),
  roles: z.array(z.object({ role: z.string(), rate: z.number() })),
  userSet: z.array(z.string()),
});
export const CostOutput = z
  .object({ kind: z.literal("cost"), action: z.string().nullish(), blocks: z.array(ChartBlock), assumptionsChanged: z.boolean().nullish(), whatIf: WhatIfInputs.nullish() })
  .passthrough();
export const Pm4pyOutput = z.object({ kind: z.literal("pm4py"), tool: z.string().nullish(), caseType: z.string().nullish(), text: z.string().nullish(), truncated: z.boolean().nullish() }).passthrough();
export const TodosOutput = z.object({ kind: z.literal("todos"), count: z.number().nullish() }).passthrough();

export const ToolOutput = z.discriminatedUnion("kind", [SchemaOutput, SqlOutput, AnalysisOutput, ChartOutput, CostOutput, Pm4pyOutput, TodosOutput]);
export type ToolOutput = z.infer<typeof ToolOutput>;
export type SqlOutput = z.infer<typeof SqlOutput>;
export type AnalysisOutput = z.infer<typeof AnalysisOutput>;
export type CostOutput = z.infer<typeof CostOutput>;
export type Pm4pyOutput = z.infer<typeof Pm4pyOutput>;

/** Artifact kinds this UI knows how to draw. Anything else is shown as a generic step, never an error. */
export const KNOWN_KINDS: readonly string[] = ToolOutput.options.map((o) => o.shape.kind.value);

/** What /api/datasets returns for the selector and the "About this company" panel. */
export const Dataset = z.object({
  id: z.string(),
  title: z.string(),
  shortTitle: z.string(),
  description: z.string(),
  attribution: z.string(),
  defaultUnitLabel: z.string().nullish(),
  kind: z.enum(["real", "simulated"]),
  story: z.string().nullish(),
  starterQuestions: z.array(z.string()).nullish(),
  facts: z.object({ events: z.number(), objects: z.number(), activities: z.number(), from: z.string(), to: z.string() }).nullish(),
});
export type Dataset = z.infer<typeof Dataset>;
export const DatasetList = z.object({ datasets: z.array(Dataset), defaultId: z.string() });
