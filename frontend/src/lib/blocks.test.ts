import { describe, expect, it } from "vitest";
import { resolveBlock } from "./blocks";

const spec = { type: "hbar", title: "Waits", resultId: "r_1", xKey: "step", series: [{ key: "days", label: "Days" }] };

describe("resolveBlock", () => {
  it("draws an ok block as a chart", () => {
    const r = resolveBlock({ spec, status: "ok", data: [{ step: "a", days: 1 }], overflow: null });
    expect(r.view).toBe("chart");
  });
  it("shows an empty card with the backend's reason, not an error", () => {
    expect(resolveBlock({ spec, status: "empty", data: [], emptyReason: "No transitions with n ≥ 30." })).toMatchObject({ view: "empty", reason: "No transitions with n ≥ 30." });
  });
  it("turns an invalid block into an error card that keeps the title", () => {
    expect(resolveBlock({ spec, status: "invalid", data: [], invalidReason: "unknown resultId" })).toMatchObject({ view: "error", title: "Waits", reason: "unknown resultId" });
  });
  it("never throws on garbage and falls back to an error card", () => {
    expect(resolveBlock(null).view).toBe("error");
    expect(resolveBlock({ spec: { type: "hbar" }, status: "ok", data: [] }).view).toBe("error");
  });
  it("renders an unknown chart type as a table when rows exist", () => {
    const r = resolveBlock({ spec: { ...spec, type: "sankey" }, status: "ok", data: [{ step: "a", days: 1 }] });
    expect(r.view).toBe("table");
  });
  it("flags a chart whose columns are missing from the rows", () => {
    expect(resolveBlock({ spec, status: "ok", data: [{ other: 1 }] }).view).toBe("error");
  });
  it("routes stat and table specs to their own views", () => {
    const tiles = { type: "stat", title: "T", resultId: "r_2", tiles: [{ valueKey: "n", label: "N" }] };
    expect(resolveBlock({ spec: tiles, status: "ok", data: [{ n: 3 }] }).view).toBe("stat");
    const tbl = { type: "table", title: "T", resultId: "r_3", columns: [{ key: "a", label: "A" }] };
    expect(resolveBlock({ spec: tbl, status: "ok", data: [{ a: 1 }] }).view).toBe("table");
  });
});
