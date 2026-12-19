import { describe, expect, it } from "vitest";
import { COMPANIES, CREDITS } from "./companies";

// What a visitor reads: each dataset as a business ("a bank that lends to consumers"), never a dataset code.
const CRYPTIC = /\bBPI\b|bpic|\bP2P\b|\bOCEL\b|edition|order management|procure-to-pay|container logistics/i;

describe("landing companies", () => {
  it("names and describes every dataset as a business", () => {
    for (const c of COMPANIES) {
      expect(c.name, c.id).not.toMatch(CRYPTIC);
      expect(c.blurb, c.id).not.toMatch(CRYPTIC);
    }
    expect(new Set(COMPANIES.map((c) => c.name)).size).toBe(COMPANIES.length);
  });

  it("labels each credit by its business; the source title stays in the citation", () => {
    for (const c of CREDITS) expect(c.name).not.toMatch(CRYPTIC);
  });
});
