import { describe, expect, it } from "vitest";
import { chartNumber, formatTick, formatValue, humanizeKey, wrapLabel } from "./format";

describe("formatValue", () => {
  it("formats by the spec's NumberFormat", () => {
    expect(formatValue(1234567, "integer")).toBe("1,234,567");
    expect(formatValue(13.94, "days1")).toBe("13.9 d");
    expect(formatValue(84.55, "percent1")).toBe("84.6%");
    expect(formatValue(21008, "compact")).toBe("21K");
  });
  it("never invents a currency sign: money is a plain number unless the currency is known", () => {
    expect(formatValue(4761910, "currency0")).toBe("4,761,910");
    expect(formatValue(4761910, "currency0", "currency units")).toBe("4,761,910");
    expect(formatValue(4761910, "currency0", "EUR")).toBe("€4,761,910");
    expect(formatTick(1_032_816, "currency0")).toBe("1M");
  });
  it("shows missing values as a dash and passes strings through", () => {
    expect(formatValue(null)).toBe("—");
    expect(formatValue("pick item")).toBe("pick item");
  });
  it("shortens long category ticks", () => {
    expect(formatTick("x".repeat(40)).length).toBe(28);
    expect(formatTick(12500, "integer")).toBe("12.5K");
  });
});

describe("chartNumber", () => {
  it("uses one style for every value on a chart", () => {
    const big = chartNumber(184_000);
    expect([big(184_000), big(7659)]).toEqual(["184K", "7.7K"]);
    const small = chartNumber(18_400);
    expect([small(18_400), small(7659)]).toEqual(["18,400", "7,659"]);
  });
});

describe("humanizeKey", () => {
  it("puts known keys in words and sentence-cases the rest", () => {
    expect(humanizeKey("n")).toBe("Times seen");
    expect(humanizeKey("activity")).toBe("Step");
    expect(humanizeKey("cases_with_rework")).toBe("Cases with rework");
    expect(humanizeKey("orders.price")).toBe("Orders price");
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
