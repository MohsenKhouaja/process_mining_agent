import { describe, expect, it } from "vitest";
import { COMPANIES, CREDITS, companyById } from "./companies";

// What a visitor reads: each dataset as a business ("a bank that lends to consumers"), never a dataset code.
const CRYPTIC = /\bBPI\b|bpic|\bP2P\b|\bOCEL\b|edition|order management|procure-to-pay|container logistics/i;

describe("companies", () => {
  it("names and describes every dataset as a business", () => {
    for (const c of COMPANIES) {
      expect(c.title, c.id).not.toMatch(CRYPTIC);
      expect(c.short, c.id).not.toMatch(CRYPTIC);
      expect(c.blurb, c.id).not.toMatch(CRYPTIC);
    }
    expect(new Set(COMPANIES.map((c) => c.short)).size).toBe(COMPANIES.length);
  });

  it("lists real data first", () => {
    const kinds = COMPANIES.map((c) => c.kind);
    expect(kinds.lastIndexOf("real")).toBeLessThan(kinds.indexOf("simulated"));
  });

  it("credits every company", () => {
    for (const c of COMPANIES) expect(CREDITS.some((x) => x.id === c.id), c.id).toBe(true);
    expect(companyById("p2p")?.short).toBe("Bike maker");
    expect(companyById("nope")).toBeUndefined();
  });

  it("keeps the usual path's share a percentage", () => {
    for (const c of COMPANIES) {
      expect(c.pathShare).toBeGreaterThan(0);
      expect(c.pathShare).toBeLessThanOrEqual(100);
      expect(c.path.length).toBeGreaterThan(1);
    }
  });
});
