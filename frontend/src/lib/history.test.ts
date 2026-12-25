import { describe, expect, it } from "vitest";
import { HISTORY_KEY, LEGACY_KEY, MAX_THREADS, activeEntry, addEntry, emptyHistory, loadHistory, parseHistory, relativeTime, removeEntry, restoreEntry, saveHistory } from "./history";

const e = (n: number, d = "om") => ({ threadId: `th_${n}`, datasetId: d });
const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};

describe("history list", () => {
  it("adds newest first and makes it active", () => {
    const s = addEntry(addEntry(emptyHistory(), e(1)), e(2));
    expect(s.threads.map((t) => t.threadId)).toEqual(["th_2", "th_1"]);
    expect(s.active).toBe("th_2");
  });
  it("re-adding moves to the front without duplicating", () => {
    const s = addEntry(addEntry(addEntry(emptyHistory(), e(1)), e(2)), e(1));
    expect(s.threads.map((t) => t.threadId)).toEqual(["th_1", "th_2"]);
  });
  it("caps at 50, dropping the oldest", () => {
    let s = emptyHistory();
    for (let i = 0; i < MAX_THREADS + 5; i++) s = addEntry(s, e(i));
    expect(s.threads).toHaveLength(MAX_THREADS);
    expect(s.threads[0]!.threadId).toBe(`th_${MAX_THREADS + 4}`);
    expect(s.threads.some((t) => t.threadId === "th_0")).toBe(false);
  });
  it("removing the active conversation clears active", () => {
    const s = removeEntry(addEntry(addEntry(emptyHistory(), e(1)), e(2)), "th_2");
    expect(s.threads.map((t) => t.threadId)).toEqual(["th_1"]);
    expect(s.active).toBeNull();
    expect(activeEntry(s)).toBeNull();
  });
  it("removing another one keeps active", () => expect(removeEntry(addEntry(addEntry(emptyHistory(), e(1)), e(2)), "th_1").active).toBe("th_2"));
});

describe("parse / migrate / storage", () => {
  it("migrates the old single-thread pointer and deletes the old key", () => {
    const st = mem({ [LEGACY_KEY]: JSON.stringify({ threadId: "th_old", datasetId: "p2p" }) });
    const s = loadHistory(st);
    expect(s).toEqual({ threads: [{ threadId: "th_old", datasetId: "p2p" }], active: "th_old" });
    expect(st.m.has(LEGACY_KEY)).toBe(false);
    expect(JSON.parse(st.m.get(HISTORY_KEY)!).threads).toHaveLength(1);
  });
  it("prefers the new key over a leftover old one", () => {
    const s = parseHistory(JSON.stringify({ threads: [e(1)], active: null }), JSON.stringify(e(9)));
    expect(s.threads.map((t) => t.threadId)).toEqual(["th_1"]);
  });
  it("survives garbage, duplicates, bad entries and an unknown active id", () => {
    expect(parseHistory("{nope")).toEqual(emptyHistory());
    const s = parseHistory(JSON.stringify({ threads: [e(1), e(1), { threadId: 5 }, null, e(2)], active: "th_zzz" }));
    expect(s.threads.map((t) => t.threadId)).toEqual(["th_1", "th_2"]);
    expect(s.active).toBeNull();
  });
  it("round-trips through save and load", () => {
    const st = mem();
    saveHistory(st, addEntry(emptyHistory(), e(3, "bpic17")));
    expect(loadHistory(st)).toEqual({ threads: [e(3, "bpic17")], active: "th_3" });
  });
  it("a throwing store gives an empty history", () => {
    const bad = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => {} };
    expect(loadHistory(bad)).toEqual(emptyHistory());
    expect(() => saveHistory(bad, emptyHistory())).not.toThrow();
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  it.each([
    ["2026-12-19T11:59:40Z", "just now"],
    ["2026-12-19T11:55:00Z", "5 min ago"],
    ["2026-12-19T10:00:00Z", "2 h ago"],
    ["2026-12-16T12:00:00Z", "3 d ago"],
  ])("%s -> %s", (t, out) => expect(relativeTime(t, now)).toBe(out));
  it("falls back to a short date for old items and empty for bad input", () => {
    expect(relativeTime("2026-11-02T12:00:00Z", now)).toMatch(/2 Nov/);
    expect(relativeTime("garbage", now)).toBe("");
    expect(relativeTime(undefined, now)).toBe("");
  });
});

describe("restoreEntry (undo a removal)", () => {
  it("puts the conversation back at its old place without opening it", () => {
    const s = { threads: [{ threadId: "a", datasetId: "om" }, { threadId: "c", datasetId: "om" }], active: "c" };
    const r = restoreEntry(s, { threadId: "b", datasetId: "p2p" }, 1);
    expect(r.threads.map((t) => t.threadId)).toEqual(["a", "b", "c"]);
    expect(r.active).toBe("c");
  });
});
