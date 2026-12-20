import { describe, expect, it } from "vitest";
import { editFrom, isEdited, parseAmount, toOverrides, type WhatIf } from "./whatif";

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
  it("sends every value as an override the backend can merge", () => {
    const e = { ...editFrom(W), rates: { "AR clerk": "60" }, exceptionPct: 30 };
    expect(toOverrides(e)).toEqual({ role_rates: { "AR clerk": 60 }, handling_minutes: { "payment reminder": 6 }, exception_rate: 0.3 });
  });
  it("skips fields that are being typed and are not numbers yet", () => {
    const e = { ...editFrom(W), rates: { "AR clerk": "" }, minutes: { "payment reminder": "-3" } };
    expect(toOverrides(e)).toEqual({ exception_rate: 0.15 });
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
