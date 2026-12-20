import { SseParser } from "./sse";
import type { WireEvent } from "./reducer";

/**
 * Follows one assistant turn to its end across several HTTP responses.
 *
 * The backend runs the turn on its own and ends each response after a time slice with a `data-continue` event
 * (so no request nears the Vercel proxy's limit); a connection can also just drop. Either way we reattach with
 * the number of events already applied and keep going until the turn's `finish` event. Every reattach names the
 * turn it follows (from the `x-observe-turn` header or the slice marker), so a newer turn on the thread is never
 * mixed in at the old index: the backend answers 204 instead.
 */
export type FollowResult = "finished" | "gone";

export async function followTurn(opts: {
  /** The response of POST /api/chat, or null to start by reattaching (page reload mid-answer). */
  first: Response | null;
  /** GET /api/threads/{id}/stream?from=n&turn=id; null when the backend has no such turn (204). */
  reattach: (from: number, turn: string | null) => Promise<Response | null>;
  onEvents: (events: WireEvent[]) => void;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
}): Promise<FollowResult> {
  const { reattach, onEvents, signal, maxRetries = 6 } = opts;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let applied = 0;
  let failures = 0;
  let res: Response | null = opts.first;
  let turn: string | null = null;

  for (;;) {
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    if (!res) {
      try {
        res = await reattach(applied, turn);
      } catch (e) {
        if (signal?.aborted) throw e;
        failures += 1;
        if (failures >= maxRetries) throw e;
        await sleep(Math.min(8000, 500 * 2 ** (failures - 1)));
        continue;
      }
      if (!res) return "gone";
    }
    let finished = false;
    turn = res.headers.get("x-observe-turn") ?? turn;
    try {
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      const parser = new SseParser();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const all = parser.push(dec.decode(value, { stream: true })) as WireEvent[];
        for (const e of all) if (e.type === "data-continue") turn = ((e as { data?: { turn?: string } }).data?.turn ?? turn);
        const evs = all.filter((e) => e.type !== "data-continue");
        if (!evs.length) continue;
        applied += evs.length;
        failures = 0;
        if (evs.some((e) => e.type === "finish")) finished = true;
        onEvents(evs);
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      // dropped mid-read: fall through and reattach from what we have
    }
    if (finished) return "finished";
    res = null;
  }
}
