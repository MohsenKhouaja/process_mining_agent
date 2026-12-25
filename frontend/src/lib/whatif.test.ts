import { describe, expect, it } from "vitest";
import { amountProblem, editFrom, hasOverrides, isEdited, parseAmount, toOverrides, type WhatIf } from "./whatif";

const W: WhatIf = {
  objectType: "orders",
  automateActivities: ["payment reminder"],
  exceptionRate: 0.15,
  currency: "currency units",
  activities: [{ name: "payment reminder", minutes: 6, role: "AR clerk" }],
  roles: [{ role: "AR clerk", rate: 45 }],
  userSet: [],
};

describe("what-if card logic", () => {
  it("starts from the estimate's own numbers", () => {
    expect(editFrom(W)).toEqual({ rates: { "AR clerk": "45" }, minutes: { "payment reminder": "6" }, exceptionPct: 15 });
  });
  it("sends only what the user changed (the backend merges it into earlier edits)", () => {
    const e = { ...editFrom(W), rates: { "AR clerk": "60" }, exceptionPct: 30 };
    expect(toOverrides(e, W)).toEqual({ role_rates: { "AR clerk": 60 }, exception_rate: 0.3 });
  });
  it("sends nothing when nothing changed, so the card doesn't claim the numbers are yours", () => {
    expect(hasOverrides(toOverrides(editFrom(W), W))).toBe(false);
  });
  it("skips fields that are being typed, are not numbers, or are out of range", () => {
    const e = { ...editFrom(W), rates: { "AR clerk": "99999999999" }, minutes: { "payment reminder": "-3" } };
    expect(toOverrides(e, W)).toEqual({});
  });
  it("explains a bad field in words", () => {
    expect(amountProblem("abc", 1000)).toBe("Enter a number, like 45.");
    expect(amountProblem("-50", 1000)).toBe("Use a number of 0 or more.");
    expect(amountProblem("5000", 1000)).toBe("Use a number up to 1,000.");
    expect(amountProblem("1,250", 1000)).toBe("Use a number up to 1,000.");
    expect(amountProblem("45", 1000)).toBeNull();
  });
  it("parses amounts with separators and rejects negatives", () => {
    expect(parseAmount("1,250.5")).toBe(1250.5);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-1")).toBeNull();
  });
  it("knows when the numbers are the user's", () => {
    expect(isEdited(W)).toBe(false);
    expect(isEdited({ ...W, userSet: ["rate:AR clerk"] })).toBe(true);
  });
});
