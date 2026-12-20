"""Turns that outlive their HTTP request.

A turn runs as a background task owned by the app and writes its wire events into a per-thread `TurnBuffer`.
HTTP responses only *tail* that buffer: a dropped connection (or the Vercel proxy's time limit) stops the tail,
never the turn. Each response is cut into slices: after `slice_s` the backend ends it itself with a
`data-continue` event, and the browser reattaches with `GET /api/threads/{id}/stream?from=<n>&turn=<id>`.
The turn id keeps a late reattach from being served a newer turn's events at the old index.
"""
from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Any

from observe.api.stream import DONE, KEEPALIVE, encode

KEEP_FINISHED_S = 600   # a finished turn stays replayable this long (late reconnects, page reloads)


class TurnBuffer:
    def __init__(self, thread_id: str):
        self.thread_id = thread_id
        self.turn_id = "turn_" + uuid.uuid4().hex[:12]
        self.events: list[dict[str, Any]] = []
        self.done = False
        self.finished_at: float | None = None
        self.task: asyncio.Task | None = None
        self._cond = asyncio.Condition()

    async def append(self, ev: dict[str, Any]) -> None:
        async with self._cond:
            self.events.append(ev)
            self._cond.notify_all()

    async def close(self) -> None:
        async with self._cond:
            self.done, self.finished_at = True, time.monotonic()
            self._cond.notify_all()

    async def tail(self, start: int, slice_s: float, keepalive_s: float) -> AsyncIterator[bytes]:
        """Events from index `start`; keep-alive comments while quiet; `[DONE]` at the end of the turn, or a
        `data-continue` event (and no `[DONE]`) when the slice is used up first."""
        loop = asyncio.get_running_loop()
        deadline = loop.time() + slice_s
        i = max(0, start)
        while True:
            batch: list[dict[str, Any]] = []
            quiet = False
            async with self._cond:
                if i < len(self.events):
                    batch = self.events[i:]
                elif self.done:
                    break
                else:
                    wait = min(keepalive_s, max(0.0, deadline - loop.time()))
                    try:
                        await asyncio.wait_for(self._cond.wait(), timeout=wait)
                    except asyncio.TimeoutError:
                        quiet = True
            for ev in batch:
                yield encode(ev)
            i += len(batch)
            if quiet:
                yield KEEPALIVE
            if loop.time() >= deadline and not (self.done and i >= len(self.events)):
                yield encode({"type": "data-continue", "data": {"from": i, "turn": self.turn_id}, "transient": True})
                return
        yield DONE


class TurnRegistry:
    """At most one live turn per thread. Finished buffers are kept for a while so a late client can replay them."""

    def __init__(self) -> None:
        self._turns: dict[str, TurnBuffer] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    def _sweep(self) -> None:
        now = time.monotonic()
        for tid, b in list(self._turns.items()):
            if b.done and b.finished_at is not None and now - b.finished_at > KEEP_FINISHED_S:
                del self._turns[tid]

    def get(self, thread_id: str) -> TurnBuffer | None:
        self._sweep()
        return self._turns.get(thread_id)

    def running(self, thread_id: str) -> bool:
        b = self._turns.get(thread_id)
        return b is not None and not b.done

    def start(self, thread_id: str, run: Callable[[TurnBuffer], Awaitable[None]]) -> TurnBuffer:
        self._sweep()
        buf = TurnBuffer(thread_id)
        self._turns[thread_id] = buf

        async def main() -> None:
            try:
                await run(buf)
            finally:
                await buf.close()

        buf.task = asyncio.create_task(main(), name=f"turn-{thread_id}")
        return buf

    def lock(self, thread_id: str) -> asyncio.Lock:
        """Held while a turn is being started and while a cost edit runs, so the two never touch the thread at once."""
        return self._locks.setdefault(thread_id, asyncio.Lock())

    async def cancel(self, thread_id: str, wait_s: float = 10.0) -> bool:
        """Cancel the running turn and wait (bounded) until it has really stopped, so the next question isn't refused."""
        b = self._turns.get(thread_id)
        if b is None or b.done or b.task is None:
            return False
        b.task.cancel()
        await asyncio.wait({b.task}, timeout=wait_s)
        return True

    async def shutdown(self) -> None:
        tasks = [b.task for b in self._turns.values() if b.task and not b.done]
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
