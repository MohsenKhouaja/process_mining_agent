import { describe, expect, it } from "vitest";
import { isHiddenStep, isUnknownKind, plainSchemaSummary, pm4pyLabel, sameLabel, stepLabel } from "./steps";
import type { ToolPart } from "./wire/reducer";
import { KNOWN_KINDS, ToolOutput } from "./wire/schema";

describe("pm4py step label", () => {
  it("says what the step looked at in plain words, never the tool name", () => {
    expect(pm4pyLabel("get_variants")).toBe("The usual routes");
    expect(pm4pyLabel("discover_handover_network")).toBe("Who passes work to whom");
    expect(pm4pyLabel("discover_temporal_profile")).toBe("Time between steps");
  });
  it("falls back to a plain phrase for a tool it does not know, or a missing one", () => {
    expect(pm4pyLabel("x")).toBe("Looked closer at the process");
    expect(pm4pyLabel(undefined)).toBe("Looked closer at the process");
  });
  it("is used for the streaming tool input", () => {
    expect(stepLabel("pm4py", { tool: "discover_temporal_profile", args: {}, case_type: "items" })).toBe("Time between steps");
    expect(stepLabel("pm4py", { tool: "get_var" })).toBe("Looked closer at the process"); // partial input while streaming
    expect(stepLabel("pm4py", undefined)).toBe("Looked closer at the process");
  });
  it("labels the other steps without technical words", () => {
    for (const [tool, input] of [["get_schema", {}], ["run_sql", {}], ["run_analysis", { analysis: "variants" }], ["run_analysis", { analysis: "bottlenecks" }]] as const)
      expect(stepLabel(tool, input)).not.toMatch(/schema|quer|analysis|cases/i);
  });
});

describe("pm4py artifact and unknown kinds", () => {
  it("parses the pm4py artifact", () => {
    const r = ToolOutput.safeParse({ kind: "pm4py", tool: "get_variants", caseType: null, text: "[]", truncated: true });
    expect(r.success).toBe(true);
  });
  it("a future kind fails the strict parse but is classed unknown, not broken", () => {
    const future = { kind: "heatmap", cells: [] };
    expect(ToolOutput.safeParse(future).success).toBe(false);
    expect(isUnknownKind(future, KNOWN_KINDS)).toBe(true);
  });
  it("a known kind with a bad shape, or a non-object, is not 'unknown'", () => {
    expect(isUnknownKind({ kind: "sql", status: "nope" }, KNOWN_KINDS)).toBe(false);
    expect(isUnknownKind("text", KNOWN_KINDS)).toBe(false);
    expect(isUnknownKind(null, KNOWN_KINDS)).toBe(false);
  });
  it("knows every kind the backend contract lists", () => expect(KNOWN_KINDS).toEqual(expect.arrayContaining(["schema", "sql", "analysis", "chart", "cost", "pm4py", "todos"])));
});

describe("quiet failures", () => {
  const part = (over: Partial<ToolPart>): ToolPart => ({ type: "tool", toolCallId: "c", toolName: "run_sql", state: "output-available", ...over });
  it("hides a failed tool call", () => expect(isHiddenStep(part({ state: "output-error", errorText: "boom" }))).toBe(true));
  it("hides a SQL step whose query failed", () => expect(isHiddenStep(part({ output: { kind: "sql", status: "error", error: { message: "x" } } }))).toBe(true));
  it("hides a chart that could not be drawn", () =>
    expect(isHiddenStep(part({ toolName: "render_chart", output: { kind: "chart", block: { spec: { type: "bar", title: "t", resultId: "r_0123456789" }, status: "invalid", data: [], overflow: null } } }))).toBe(true));
  it("keeps running and successful steps", () => {
    expect(isHiddenStep(part({ state: "input-available" }))).toBe(false);
    expect(isHiddenStep(part({ output: { kind: "sql", status: "ok" } }))).toBe(false);
    expect(isHiddenStep(part({ output: { kind: "sql", status: "empty" } }))).toBe(false);
  });
});

describe("plainSchemaSummary", () => {
  it("puts the data check in plain words", () => {
    expect(plainSchemaSummary("6 object types · 11 activities · 21,008 events · 2023-04–2024-06")).toBe("6 kinds of record · 11 kinds of step · 21,008 steps recorded · Apr 2023 – Jun 2024");
  });
});

describe("sameLabel", () => {
  it("matches a step line and a card title that say the same thing", () => {
    expect(sameLabel("How often each step happens", "How often each step happens (counted per item)")).toBe(true);
    expect(sameLabel("Where work waits", "Longest waits between steps")).toBe(false);
  });
});
