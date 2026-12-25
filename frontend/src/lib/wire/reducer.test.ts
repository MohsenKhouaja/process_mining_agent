import { describe, expect, it } from "vitest";
import { foldTurn, type WireEvent } from "./reducer";

describe("text parts", () => {
  it("keeps two text parts apart when a later step reuses the same text id", () => {
    // the backend numbers text blocks per model step, so step 2 starts again at t_1
    const evs: WireEvent[] = [
      { type: "start", messageId: "m1" },
      { type: "text-start", id: "t_1" },
      { type: "text-delta", id: "t_1", delta: "I'll measure the waits." },
      { type: "text-end", id: "t_1" },
      { type: "tool-input-start", toolCallId: "c1", toolName: "run_analysis" },
      { type: "tool-output-available", toolCallId: "c1", output: { kind: "analysis", analysis: "bottlenecks", blocks: [] } },
      { type: "text-start", id: "t_1" },
      { type: "text-delta", id: "t_1", delta: "Orders wait longest " },
      { type: "text-delta", id: "t_1", delta: "before payment." },
      { type: "text-end", id: "t_1" },
      { type: "finish" },
    ];
    const texts = foldTurn(evs).parts.flatMap((p) => (p.type === "text" ? [p.text] : []));
    expect(texts).toEqual(["I'll measure the waits.", "Orders wait longest before payment."]);
  });

  it("starts a text part when a delta arrives without a text-start", () => {
    const t = foldTurn([{ type: "text-delta", id: "x", delta: "hi" }]);
    expect(t.parts).toEqual([{ type: "text", text: "hi", textId: "x" }]);
  });
});
