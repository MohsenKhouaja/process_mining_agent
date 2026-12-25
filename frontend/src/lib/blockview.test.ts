import { describe, expect, it } from "vitest";
import { plainEmptyReason, singleRowTiles } from "./blockview";
import type { ChartBlock } from "./wire/schema";

describe("plainEmptyReason", () => {
  it("replaces method notation with a plain sentence", () => {
    expect(plainEmptyReason("No transitions with n ≥ 1000000.")).toMatch(/^Nothing matched/);
    expect(plainEmptyReason("The query returned no rows")).toMatch(/^Nothing matched/);
  });
  it("keeps a reason that is already plain", () => expect(plainEmptyReason("None of these have dates.")).toBe("None of these have dates."));
});

describe("singleRowTiles", () => {
  const stacked: ChartBlock = {
    spec: { type: "stacked-bar", stack: "percent", title: "On the usual route", resultId: "r_1", xKey: "name", series: [{ key: "on", label: "On the usual route", format: "integer" }, { key: "off", label: "Other routes", format: "integer" }] },
    status: "ok",
    data: [{ name: "Items", on: 1184, off: 6475 }],
  };
  it("turns a one-row 100% stack into share tiles with the counts beside them", () => {
    const t = singleRowTiles(stacked)!;
    expect(t.spec.type).toBe("stat");
    expect(t.spec.tiles!.map((x) => x.label)).toEqual(["On the usual route", "Other routes"]);
    expect(Math.round(t.data[0]!.on__pct as number)).toBe(15);
    expect(t.spec.tiles![0]!.unit).toBe("(1,184)");
  });
  it("leaves charts with several rows alone", () => {
    expect(singleRowTiles({ ...stacked, data: [...stacked.data, { name: "B", on: 1, off: 2 }] })).toBeNull();
  });
});
