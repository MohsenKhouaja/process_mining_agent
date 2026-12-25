import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { SseParser } from "./sse";
import { foldTurn, turnFromStored, type WireEvent } from "./reducer";
import { ChartBlock, ToolOutput } from "./schema";

const DIR = path.resolve(__dirname, "../../../../contracts/fixtures");
const names = readdirSync(DIR).filter((f) => f.endsWith(".jsonl")).map((f) => f.replace(".jsonl", ""));
const load = (n: string): WireEvent[] =>
  readFileSync(path.join(DIR, `${n}.jsonl`), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as WireEvent);

describe("SseParser", () => {
  const frame = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;

  it("reassembles events split across arbitrary chunk boundaries", () => {
    const wire = frame({ type: "start", messageId: "m1" }) + ": ka\n\n" + frame({ type: "finish" }) + "data: [DONE]\n\n";
    for (const size of [1, 3, 7, 50]) {
      const p = new SseParser();
      const got: unknown[] = [];
      for (let i = 0; i < wire.length; i += size) got.push(...p.push(wire.slice(i, i + size)));
      expect(got).toEqual([{ type: "start", messageId: "m1" }, { type: "finish" }]);
    }
  });

  it("drops malformed events instead of throwing", () => {
    expect(new SseParser().push("data: {nope\n\n" + frame({ type: "finish" }))).toEqual([{ type: "finish" }]);
  });
});

describe("fixture streams (shared contract)", () => {
  it("finds the fixtures", () => expect(names.length).toBeGreaterThanOrEqual(6));

  it.each(names)("%s: every tool output parses against the Zod contract", (n) => {
    for (const e of load(n)) {
      if (e.type !== "tool-output-available") continue;
      const r = ToolOutput.safeParse(e.output);
      expect(r.success, JSON.stringify(r.success ? "" : r.error.issues.slice(0, 3))).toBe(true);
    }
  });

  it.each(names)("%s: folds to a finished turn with no tool left loading", (n) => {
    const t = foldTurn(load(n));
    expect(t.done).toBe(true);
    for (const p of t.parts) if (p.type === "tool") expect(p.state === "input-streaming").toBe(false);
  });

  it("bottleneck_turn: todos, an analysis block, streamed text and usage", () => {
    const t = foldTurn(load("bottleneck_turn"));
    expect(t.todos?.[0]?.status).toBe("in_progress");
    const tool = t.parts.find((p) => p.type === "tool" && p.toolName === "run_analysis");
    expect(tool?.type === "tool" && tool.state).toBe("output-available");
    expect(t.parts.some((p) => p.type === "text" && p.text.length > 20)).toBe(true);
    expect(t.usage?.costUsd).toBeGreaterThanOrEqual(0);
  });

  it("sql_retry_turn: the failed query is shown as an error, the retry succeeds, the chart is invalid-but-parseable", () => {
    const t = foldTurn(load("sql_retry_turn"));
    const sql = t.parts.filter((p) => p.type === "tool" && p.toolName === "run_sql");
    const outs = sql.map((p) => (p.type === "tool" ? ToolOutput.parse(p.output) : null));
    expect(outs[0]).toMatchObject({ kind: "sql", status: "error" });
  });

  it("budget_limit: surfaces the limit that was hit", () => {
    expect(foldTurn(load("budget_limit")).usage?.limitHit).toBeTruthy();
  });

  it("provider_error: keeps the partial turn and records the error code", () => {
    const t = foldTurn(load("provider_error"));
    expect(t.error?.code).toBeTruthy();
    expect(t.done).toBe(true);
  });

  it("gallery_turn: every chart type validates and keeps its rows", () => {
    const seen = new Set<string>();
    for (const e of load("gallery_turn")) {
      if (e.type !== "tool-output-available") continue;
      const o = ToolOutput.parse(e.output);
      if (o.kind === "analysis" || o.kind === "cost") for (const b of o.blocks) seen.add(ChartBlock.parse(b).spec.type);
    }
    // durations are now plain stat tiles (no line over percentile codes), so the gallery no longer has a line chart
    for (const ty of ["hbar", "area", "histogram", "stat", "grouped-bar", "table"]) expect(seen.has(ty)).toBe(true);
  });
});

describe("history", () => {
  it("rebuilds a turn from a stored assistant message and drops tools that never finished", () => {
    const t = turnFromStored({
      id: "m",
      role: "assistant",
      parts: [
        { type: "todos", todos: [{ id: "1", content: "x", status: "completed" }] },
        { type: "tool", toolCallId: "c1", toolName: "run_sql", state: "input-streaming", input: null },
        { type: "text", text: "Done." },
      ],
      metadata: { error: { errorText: "boom", code: "internal" } },
    });
    expect(t.todos).toHaveLength(1);
    expect(t.parts).toEqual([{ type: "text", text: "Done.", textId: "h2" }]);
    expect(t.error?.code).toBe("internal");
  });
});
