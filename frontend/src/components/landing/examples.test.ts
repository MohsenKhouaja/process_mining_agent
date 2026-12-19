import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ChartBlock } from "@/lib/wire/schema";
import { BOTTLENECKS, BOTTLENECK_ANSWER, COST_ASSUMPTIONS, COST_TILES, DURATION_SPREAD, EXCEPTION_STEPS, MONTHLY_VOLUME } from "./examples";

const DIR = path.resolve(__dirname, "../../../../contracts/fixtures");
const events = (n: string) => readFileSync(path.join(DIR, `${n}.jsonl`), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { type: string; delta?: string; output?: { blocks?: ChartBlock[] } });
const blocksOf = (n: string) => events(n).flatMap((e) => (e.type === "tool-output-available" ? (e.output?.blocks ?? []) : []));

describe("landing example blocks", () => {
  it.each([BOTTLENECKS, COST_TILES, COST_ASSUMPTIONS, DURATION_SPREAD, EXCEPTION_STEPS, MONTHLY_VOLUME])("%#: parses against the chart contract", (b) => {
    expect(ChartBlock.safeParse(b).success).toBe(true);
  });

  // The fixtures live outside the frontend folder; skip the cross-check where they are not checked out.
  const has = existsSync(DIR);
  it.skipIf(!has)("matches the shared fixtures (same rows, same title)", () => {
    const g = blocksOf("gallery_turn");
    const same = (ex: ChartBlock, src: ChartBlock | undefined) => {
      expect(src, ex.spec.title).toBeDefined();
      expect(ex.data).toEqual(src!.data);
    };
    same(BOTTLENECKS, blocksOf("bottleneck_turn").find((b) => b.spec.title === BOTTLENECKS.spec.title));
    same(COST_TILES, g.find((b) => b.spec.title === COST_TILES.spec.title));
    same(COST_ASSUMPTIONS, g.find((b) => b.spec.title === COST_ASSUMPTIONS.spec.title));
    same(DURATION_SPREAD, g.find((b) => b.spec.title === DURATION_SPREAD.spec.title));
    same(MONTHLY_VOLUME, g.find((b) => b.spec.title === MONTHLY_VOLUME.spec.title));
  });

  it.skipIf(!has)("the exception chart is a subset of the fixture's activity rows", () => {
    const full = blocksOf("gallery_turn").find((b) => b.spec.title === "How often each step happens")!;
    for (const r of EXCEPTION_STEPS.data) expect(full.data).toContainEqual(r);
    expect(EXCEPTION_STEPS.spec.caption).toMatch(/subset|exception steps from the full/i);
  });

  it.skipIf(!has)("the hero answer is the fixture's answer text", () => {
    const text = events("bottleneck_turn").filter((e) => e.type === "text-delta").map((e) => e.delta).join("");
    expect(text.endsWith(BOTTLENECK_ANSWER)).toBe(true);
  });
});
