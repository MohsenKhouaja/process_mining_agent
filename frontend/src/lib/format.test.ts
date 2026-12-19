import { describe, expect, it } from "vitest";
import { formatTick, formatValue, wrapLabel } from "./format";

describe("formatValue", () => {
  it("formats by the spec's NumberFormat", () => {
    expect(formatValue(1234567, "integer")).toBe("1,234,567");
    expect(formatValue(13.94, "days1")).toBe("13.9 d");
    expect(formatValue(84.55, "percent1")).toBe("84.6%");
    expect(formatValue(4761910, "currency0")).toBe("$4,761,910");
    expect(formatValue(21008, "compact")).toBe("21K");
  });
  it("shows nulls as (null) and passes strings through", () => {
    expect(formatValue(null)).toBe("(null)");
    expect(formatValue("pick item")).toBe("pick item");
  });
  it("shortens long category ticks", () => {
    expect(formatTick("x".repeat(40)).length).toBe(28);
    expect(formatTick(12500, "integer")).toBe("12.5K");
  });
});

describe("wrapLabel", () => {
  it("keeps a short label on one line", () => expect(wrapLabel("confirm order", 20)).toEqual(["confirm order"]));
  it("wraps on word boundaries", () => expect(wrapLabel("confirm order → payment reminder", 20)).toEqual(["confirm order →", "payment reminder"]));
  it("ends the last line with an ellipsis when text is cut", () => {
    const l = wrapLabel("one two three four five six seven eight nine", 12, 2);
    expect(l).toHaveLength(2);
    expect(l[1]!.endsWith("…")).toBe(true);
    expect(l.every((x) => x.length <= 12)).toBe(true);
  });
  it("hard-cuts a single long word", () => expect(wrapLabel("Supercalifragilistic", 8, 1)).toEqual(["Superca…"]));
  it("never returns an empty array", () => expect(wrapLabel("", 10)).toEqual([""]));
});
