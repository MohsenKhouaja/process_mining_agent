import { afterEach, describe, expect, it, vi } from "vitest";
import { failure, fetchThreadSummaries, SERVER_DOWN } from "./api";

const reply = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());

describe("fetchThreadSummaries", () => {
  it("does not call the server for an empty list", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await fetchThreadSummaries([])).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
  it("sends the ids and parses summaries, skipping malformed ones", async () => {
    reply(200, { threads: [{ threadId: "th_a", datasetId: "om", createdAt: "2026-12-19T10:00:00Z", updatedAt: "2026-12-19T10:05:00Z", title: "Where do orders wait?", messageCount: 2 }, { nope: 1 }] });
    const out = await fetchThreadSummaries(["th_a", "th_b"]);
    expect(out).toHaveLength(1);
    expect(out![0]!.title).toBe("Where do orders wait?");
    expect((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toBe("/api/threads?ids=th_a,th_b");
  });
  it.each([404, 405, 500])("returns null on %i so the UI shows an empty history", async (code) => {
    reply(code, { detail: "x" });
    expect(await fetchThreadSummaries(["th_a"])).toBeNull();
  });
  it("returns null when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await fetchThreadSummaries(["th_a"])).toBeNull();
  });
});

describe("failure", () => {
  it("keeps the backend's own plain message", async () => {
    const e = await failure(new Response(JSON.stringify({ error: { code: "turn_in_progress", message: "Still answering." } }), { status: 409 }));
    expect([e.code, e.message]).toEqual(["turn_in_progress", "Still answering."]);
  });
  it("never shows a status code for a proxy page or an empty 502", async () => {
    const e = await failure(new Response("<html>Bad gateway</html>", { status: 502 }));
    expect(e.message).toBe(SERVER_DOWN);
    expect(e.message).not.toMatch(/\d{3}/);
  });
});
