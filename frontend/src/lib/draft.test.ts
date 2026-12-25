import { describe, expect, it } from "vitest";
import { draftFrom } from "./useObserveChat";

describe("draftFrom (?q= links from the landing page)", () => {
  it("reads, trims and caps the question", () => {
    expect(draftFrom("?dataset=om&q=%20Where%20do%20orders%20wait%3F%20")).toBe("Where do orders wait?");
    expect(draftFrom("?q=" + "a".repeat(900))!.length).toBe(500);
  });
  it("is null without a question", () => {
    expect(draftFrom("?dataset=om")).toBeNull();
    expect(draftFrom("?q=%20%20")).toBeNull();
  });
});
