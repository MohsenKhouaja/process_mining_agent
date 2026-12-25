import { describe, expect, it } from "vitest";
import { COMPANIES, CREDITS, LANDING_COMPANIES, companyById } from "./companies";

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

  it("shows each dataset once on the landing page, so no two cards repeat the same figures", () => {
    const sig = (c: (typeof COMPANIES)[number]) => `${c.events}/${c.cases}/${c.paths}/${c.journey.days}/${c.journey.slow}`;
    expect(new Set(LANDING_COMPANIES.map(sig)).size).toBe(LANDING_COMPANIES.length);
    expect(LANDING_COMPANIES.some((c) => c.id === "om2023")).toBe(false);
    for (const c of COMPANIES.filter((x) => x.sameDataAs)) expect(companyById(c.sameDataAs), c.id).toBeDefined();
  });

  it("keeps each journey hook a plausible median and slow tail", () => {
    for (const c of COMPANIES) {
      expect(c.journey.days, c.id).toBeGreaterThan(0);
      expect(c.journey.slow, c.id).toBeGreaterThan(c.journey.days);
      expect(c.journey.count, c.id).toBeGreaterThan(0);
    }
  });
});
