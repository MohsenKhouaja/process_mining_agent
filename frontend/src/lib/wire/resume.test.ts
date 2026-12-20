import { describe, expect, it, vi } from "vitest";
import { followTurn } from "./resume";

const sse = (events: object[], done = false) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + (done ? "data: [DONE]\n\n" : "");
const res = (body: string, turn?: string) =>
  new Response(body, { status: 200, headers: { "content-type": "text/event-stream", ...(turn ? { "x-observe-turn": turn } : {}) } });
const TURN = [{ type: "start", messageId: "m" }, { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: "Hi" }, { type: "text-end", id: "t" }, { type: "finish" }];

describe("followTurn", () => {
  it("reads one uninterrupted stream", async () => {
    const seen: object[] = [];
    const reattach = vi.fn();
    await followTurn({ first: res(sse(TURN, true)), reattach, onEvents: (e) => seen.push(...e), sleep: async () => {} });
    expect(seen).toEqual(TURN);
    expect(reattach).not.toHaveBeenCalled();
  });

  it("picks up after a planned slice end from the index the backend gives", async () => {
    const seen: object[] = [];
    const reattach = vi.fn(async (from: number) => res(sse(TURN.slice(from), true)));
    const first = res(sse([...TURN.slice(0, 2), { type: "data-continue", data: { from: 2 }, transient: true }]));
    await followTurn({ first, reattach, onEvents: (e) => seen.push(...e), sleep: async () => {} });
    expect(seen).toEqual(TURN);
    expect(reattach).toHaveBeenCalledWith(2, null);
  });

  it("reconnects after an unplanned drop, retrying a failed reconnect", async () => {
    const seen: object[] = [];
    let calls = 0;
    const reattach = vi.fn(async (from: number) => {
      calls += 1;
      if (calls === 1) throw new TypeError("offline");
      return res(sse(TURN.slice(from), true));
    });
    await followTurn({ first: res(sse(TURN.slice(0, 3))), reattach, onEvents: (e) => seen.push(...e), sleep: async () => {} });
    expect(seen).toEqual(TURN);
    expect(reattach.mock.calls.map((c) => c[0])).toEqual([3, 3]);
  });

  it("starts from a reattach when there is no first response (page reload mid-answer)", async () => {
    const seen: object[] = [];
    await followTurn({ first: null, reattach: async (from) => res(sse(TURN.slice(from), true)), onEvents: (e) => seen.push(...e), sleep: async () => {} });
    expect(seen).toEqual(TURN);
  });

  it("stops when the backend no longer has the turn", async () => {
    const seen: object[] = [];
    const out = await followTurn({ first: res(sse(TURN.slice(0, 2))), reattach: async () => null, onEvents: (e) => seen.push(...e), sleep: async () => {} });
    expect(seen).toEqual(TURN.slice(0, 2));
    expect(out).toBe("gone");
  });

  it("gives up after repeated network failures", async () => {
    const reattach = vi.fn(async () => {
      throw new TypeError("offline");
    });
    await expect(followTurn({ first: res(sse(TURN.slice(0, 1))), reattach, onEvents: () => {}, sleep: async () => {}, maxRetries: 3 })).rejects.toThrow();
    expect(reattach).toHaveBeenCalledTimes(3);
  });

  it("reattaches to the same turn it started with, never to a newer one", async () => {
    const reattach = vi.fn(async (from: number) => res(sse(TURN.slice(from), true), "turn_a"));
    await followTurn({ first: res(sse(TURN.slice(0, 3)), "turn_a"), reattach, onEvents: () => {}, sleep: async () => {} });
    expect(reattach).toHaveBeenCalledWith(3, "turn_a");
  });

  it("learns the turn from a slice marker or from the first reattach after a reload", async () => {
    const calls: [number, string | null][] = [];
    const reattach = vi.fn(async (from: number, turn: string | null) => {
      calls.push([from, turn]);
      if (from === 0) return res(sse([...TURN.slice(0, 2), { type: "data-continue", data: { from: 2, turn: "turn_b" }, transient: true }]), "turn_b");
      return res(sse(TURN.slice(from), true), "turn_b");
    });
    await followTurn({ first: null, reattach, onEvents: () => {}, sleep: async () => {} });
    expect(calls).toEqual([[0, null], [2, "turn_b"]]);
  });
});
