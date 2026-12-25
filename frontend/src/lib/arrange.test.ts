import { describe, expect, it } from "vitest";
import { arrangeTurn, shownSteps } from "./arrange";
import type { AssistantTurn, Part } from "./wire/reducer";

const block = (title: string) => ({ spec: { type: "bar", title, resultId: "r_1", xKey: "x", series: [{ key: "y", label: "Y" }] }, status: "ok", data: [{ x: "a", y: 1 }] });
const analysis = (id: string, n: number): Part => ({
  type: "tool",
  toolCallId: id,
  toolName: "run_analysis",
  state: "output-available",
  output: { kind: "analysis", analysis: "overview", blocks: Array.from({ length: n }, (_, i) => block(`${id}-${i}`)) },
});
const cost: Part = { type: "tool", toolCallId: "cost", toolName: "cost_model", state: "output-available", output: { kind: "cost", blocks: [block("money")] } };
const text = (t: string, id = "t"): Part => ({ type: "text", text: t, textId: id });
const turn = (parts: Part[], extra: Partial<AssistantTurn> = {}): AssistantTurn => ({ id: "m", parts, todos: null, usage: null, error: null, done: true, ...extra });

describe("arrangeTurn (answer first)", () => {
  it("leaves a short answer in stream order", () => {
    expect(arrangeTurn(turn([text("Looking."), analysis("a", 1), text("Orders wait before payment.")]))).toBeNull();
  });

  it("puts the conclusion first, keeps the money open and folds the rest of a long answer", () => {
    const parts = [text("Let me look.", "t1"), analysis("a", 2), analysis("b", 2), cost, text("Automate the reminders.", "t2")];
    const r = arrangeTurn(turn(parts))!;
    expect(r.lead.text).toBe("Automate the reminders.");
    expect(r.open).toEqual([cost]);
    expect(r.folded).toEqual([parts[0], parts[1], parts[2]]);
    expect(shownSteps(r.folded)).toBe(2);
  });

  it("keeps the first chart open when there is no money estimate", () => {
    const parts = [analysis("a", 2), analysis("b", 3), text("Done.")];
    expect(arrangeTurn(turn(parts))!.open).toEqual([parts[0]]);
  });

  it("does nothing while running, after Stop, after an error, or without closing text", () => {
    const parts = [analysis("a", 2), analysis("b", 3), text("Done.")];
    expect(arrangeTurn(turn(parts, { done: false }))).toBeNull();
    expect(arrangeTurn(turn(parts, { stopped: true }))).toBeNull();
    expect(arrangeTurn(turn(parts, { error: { errorText: "x" } }))).toBeNull();
    expect(arrangeTurn(turn([text("First."), analysis("a", 2), analysis("b", 3)]))).toBeNull();
  });
});
