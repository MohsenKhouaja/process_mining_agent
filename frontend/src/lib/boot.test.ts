import { describe, expect, it } from "vitest";
import { chooseBoot, onReturn } from "./boot";

const ids = ["om", "p2p", "bpic17"];
const saved = { threadId: "t1", datasetId: "p2p" };

describe("chooseBoot", () => {
  it("restores the saved thread when there is no deep link", () => expect(chooseBoot({ ids, defaultId: "om", wanted: null, saved })).toEqual({ datasetId: "om", tryRestore: true }));
  it("a deep link to the same dataset keeps the saved thread", () => expect(chooseBoot({ ids, defaultId: "om", wanted: "p2p", saved })).toEqual({ datasetId: "p2p", tryRestore: true }));
  it("a deep link to another dataset starts fresh there", () => expect(chooseBoot({ ids, defaultId: "om", wanted: "bpic17", saved })).toEqual({ datasetId: "bpic17", tryRestore: false }));
  it("ignores an unknown deep link", () => expect(chooseBoot({ ids, defaultId: "om", wanted: "nope", saved: null })).toEqual({ datasetId: "om", tryRestore: false }));
  it("ignores a saved thread for a dataset that no longer exists", () => expect(chooseBoot({ ids, defaultId: "om", wanted: null, saved: { threadId: "t", datasetId: "gone" } })).toEqual({ datasetId: "om", tryRestore: false }));
});

// Next keeps /app alive while the user is on the landing page (cacheComponents), so the chat is not booted again on return.
describe("onReturn", () => {
  it("a deep link to another dataset switches to a fresh conversation there", () => expect(onReturn({ ids, wanted: "bpic17", current: "p2p" })).toEqual({ switchTo: "bpic17" }));
  it("a deep link to the open dataset keeps the open conversation", () => expect(onReturn({ ids, wanted: "p2p", current: "p2p" })).toEqual({ switchTo: null }));
  it("no deep link (browser back) keeps everything as it was", () => expect(onReturn({ ids, wanted: null, current: "p2p" })).toEqual({ switchTo: null }));
  it("ignores an unknown deep link", () => expect(onReturn({ ids, wanted: "nope", current: "p2p" })).toEqual({ switchTo: null }));
});
