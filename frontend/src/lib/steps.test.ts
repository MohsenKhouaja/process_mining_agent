import { describe, expect, it } from "vitest";
import { isUnknownKind, pm4pyLabel, stepLabel } from "./steps";
import { KNOWN_KINDS, ToolOutput } from "./wire/schema";

describe("pm4py step label", () => {
  it("turns underscores into spaces", () => expect(pm4pyLabel("get_variants")).toBe("pm4py · get variants"));
  it("adds the case type when set", () => expect(pm4pyLabel("get_variants", "orders")).toBe("pm4py · get variants · per orders"));
  it("ignores an empty or missing case type and tool", () => {
    expect(pm4pyLabel("x", "")).toBe("pm4py · x");
    expect(pm4pyLabel(undefined, null)).toBe("pm4py");
  });
  it("is used for the streaming tool input (case_type snake case on the wire)", () => {
    expect(stepLabel("pm4py", { tool: "discover_temporal_profile", args: {}, case_type: "items" })).toBe("pm4py · discover temporal profile · per items");
    expect(stepLabel("pm4py", { tool: "get_var" })).toBe("pm4py · get var"); // partial input while streaming
    expect(stepLabel("pm4py", undefined)).toBe("pm4py");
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
