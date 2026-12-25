import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CurrentTurnContext } from "@/components/chat/context";
import type { AssistantTurn } from "@/lib/wire/reducer";
import { ToolStep } from "./ToolStep";

const html = (turn: object) =>
  renderToStaticMarkup(
    <CurrentTurnContext.Provider value={{ parts: [{ type: "tool", toolCallId: "a", toolName: "run_analysis", state: "input-available", input: {} }], ...turn } as unknown as AssistantTurn}>
      <ToolStep toolCallId="a" />
    </CurrentTurnContext.Provider>,
  );

describe("a step that has not come back", () => {
  it("shows it is working while the answer runs", () => {
    expect(html({ done: false })).toContain('aria-label="Working"');
  });
  it("stops turning once the answer was stopped or failed", () => {
    for (const end of [{ done: true, stopped: true }, { done: false, error: { message: "x" } }]) {
      expect(html(end)).not.toContain('aria-label="Working"');
      expect(html(end)).toContain('aria-label="Not finished"');
    }
  });
});
