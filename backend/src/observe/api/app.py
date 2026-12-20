"""FastAPI app: the endpoints of API_CONTRACT.md. One worker, SSE for chat, shared-secret header from the Vercel proxy."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import secrets
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from observe.api.runner import TurnRunner
from observe.api.stream import HEADERS, TurnRecorder
from observe.api.threads import ThreadStore
from observe.api.turns import TurnBuffer, TurnRegistry
from observe.config import get_dataset, load_datasets, served_dataset_ids
from observe.results.store import ResultStore

log = logging.getLogger("observe.api")
KEEPALIVE_S = float(os.environ.get("OBSERVE_KEEPALIVE_S", "10"))
# Each HTTP response tails the turn for at most this long, then asks the browser to reattach: no single request
# gets near the Vercel proxy's 300 s limit, while the turn itself runs as long as it needs.
SLICE_S = float(os.environ.get("OBSERVE_STREAM_SLICE_S", "250"))


class CreateThread(BaseModel):
    datasetId: str


class ChatMessage(BaseModel):
    id: str = ""
    text: str = Field(min_length=1, max_length=4000)


class WhatIfRequest(BaseModel):
    toolCallId: str
    objectType: str | None = None
    automateActivities: list[str] = Field(min_length=1)
    overrides: dict[str, Any] = Field(default_factory=dict)   # role_rates, handling_minutes, activity_roles, exception_rate
    reset: bool = False


class ChatRequest(BaseModel):
    threadId: str
    datasetId: str
    message: ChatMessage
    retry: bool = False      # re-ask the last question after a failed answer (replaces it instead of repeating it)


def err(status: int, code: str, message: str = "") -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message or code}}, status_code=status, headers={"x-observe-wire": "1"})


def dataset_entry(ds_id: str) -> dict[str, Any]:
    cfg = get_dataset(ds_id)
    d: dict[str, Any] = {"id": ds_id, "title": cfg.title, "shortTitle": cfg.short, "description": cfg.description,
                         "attribution": cfg.attribution, "defaultUnitLabel": cfg.unit_label,
                         "kind": cfg.kind}
    d.update(cfg.about or {})
    tax = cfg.prepared_dir / "taxonomy.json"
    if tax.exists():
        t = json.loads(tax.read_text())
        d["facts"] = {"events": t["n_events"], "objects": sum(o["count"] for o in t["object_types"]),
                      "activities": len(t["activities"]), "from": (t["time_span"]["from"] or "")[:10], "to": (t["time_span"]["to"] or "")[:10]}
    return d


def create_app(*, runner: TurnRunner | None = None, data_dir: Path | str | None = None,
               dataset_ids: list[str] | None = None, secret: str | None = None, results: ResultStore | None = None,
               health: Any = None, whatif: Any = None) -> FastAPI:
    data = Path(data_dir or os.environ.get("OBSERVE_STATE_DIR", "./state"))
    data.mkdir(parents=True, exist_ok=True)
    ids = dataset_ids or served_dataset_ids()
    shared = secret if secret is not None else os.environ.get("OBSERVE_SHARED_SECRET") or None
    threads = ThreadStore(data / "threads.sqlite")
    store = results or ResultStore(data / "results.sqlite")
    turns = TurnRegistry()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with AsyncExitStack() as stack:
            app.state.health = health
            if runner is None:
                from observe.api.agent import build_agent

                agent = await build_agent(stack, data, ids, store)
                app.state.runner, app.state.health, app.state.whatif = agent.runner, agent.health, agent.whatif
            else:
                app.state.runner = runner
            yield
            await turns.shutdown()

    app = FastAPI(title="Observe API", lifespan=lifespan)
    app.state.runner, app.state.health, app.state.whatif = runner, health, whatif

    @app.middleware("http")
    async def guard(request: Request, call_next):
        if shared and request.url.path.startswith("/api/") and request.url.path != "/api/healthz":
            if not secrets.compare_digest(request.headers.get("x-observe-secret", ""), shared):
                return err(401, "unauthorized")
        resp = await call_next(request)
        resp.headers.setdefault("x-observe-wire", "1")
        return resp

    @app.get("/api/healthz")
    async def healthz():
        h = getattr(app.state, "health", None)
        mcp = await h() if h else {}
        return {"ok": all(v in ("up", "idle") for v in mcp.values()), "mcp": mcp}

    @app.get("/api/datasets")
    async def datasets():
        return {"datasets": [dataset_entry(i) for i in ids if i in load_datasets()], "defaultId": ids[0]}

    @app.post("/api/threads", status_code=201)
    async def create_thread(body: CreateThread):
        if body.datasetId not in ids:
            return err(404, "unknown_dataset", f"unknown dataset {body.datasetId!r}")
        return threads.create(body.datasetId)

    @app.get("/api/threads")
    async def list_threads(ids: str = ""):
        """Summaries for the thread ids the browser remembers (there is no way to list other people's conversations)."""
        wanted = [i for i in ids.split(",") if i.strip()][:50]
        return {"threads": threads.summaries(wanted)}

    @app.get("/api/threads/{thread_id}")
    async def get_thread(thread_id: str):
        t = threads.get(thread_id)
        if not t:
            return err(404, "thread_not_found")
        return {**t, "running": turns.running(thread_id), "messages": threads.messages(thread_id)}

    def tail_response(buf: TurnBuffer, start: int) -> StreamingResponse:
        return StreamingResponse(buf.tail(start, SLICE_S, KEEPALIVE_S), media_type="text/event-stream",
                                 headers={**HEADERS, "x-observe-turn": buf.turn_id})

    @app.get("/api/threads/{thread_id}/stream")
    async def reattach(thread_id: str, request: Request):
        """Replay a turn's events from index `from`, then follow it live (after a slice ended or a connection dropped)."""
        try:
            start = int(request.query_params.get("from", "0"))
        except ValueError:
            return err(400, "bad_request", "from must be an integer")
        buf = turns.get(thread_id)
        want = request.query_params.get("turn")
        if buf is None or (want and want != buf.turn_id):    # no turn, or a newer one replaced the turn asked for
            return Response(status_code=204, headers={"x-observe-wire": "1"})
        return tail_response(buf, start)

    @app.post("/api/threads/{thread_id}/cancel")
    async def cancel(thread_id: str):
        """Stop button. Closing the connection no longer stops a turn, so stopping is explicit."""
        return {"cancelled": await turns.cancel(thread_id)}

    @app.get("/api/results/{result_id}")
    async def get_result(result_id: str, threadId: str, offset: int = 0, limit: int = 200):
        r = store.get(threadId, result_id)
        if not r:
            return err(404, "result_not_found")
        limit = max(1, min(limit, 1024))
        rows = r.page(max(offset, 0), limit)
        total = r.total if isinstance(r.total, int) else len(r.rows)
        return {"resultId": result_id, "datasetId": r.dataset_id,
                "columns": [{"key": c, "type": t} for c, t in zip(r.columns, r.column_types)],
                "rows": [dict(zip(r.columns, row)) for row in rows], "offset": offset, "limit": limit,
                "storedRows": len(r.rows), "total": total, "totalIsLowerBound": isinstance(r.total, str)}

    @app.post("/api/threads/{thread_id}/cost")
    async def what_if(thread_id: str, body: WhatIfRequest):
        """The cost card's live what-if: recompute with the user's numbers (no model call) and keep them for later turns."""
        t = threads.get(thread_id)
        if not t:
            return err(404, "thread_not_found")
        wi = getattr(app.state, "whatif", None)
        if wi is None:
            return err(503, "not_available", "What-if is not available on this server.")
        async with turns.lock(thread_id):          # a question sent meanwhile waits for this edit (see /api/chat)
            if turns.running(thread_id):
                return err(409, "turn_in_progress", "Wait for the current answer to finish.")
            try:
                art = await wi.run(thread_id, t["datasetId"], body.objectType, body.automateActivities, body.overrides, body.reset)
            except (ValueError, TypeError) as e:
                return err(400, "bad_request", str(e)[:300])
            threads.patch_tool_output(thread_id, body.toolCallId, art)
        return art

    @app.post("/api/chat")
    async def chat(body: ChatRequest):
        t = threads.get(body.threadId)
        if not t:
            return err(404, "thread_not_found")
        if t["datasetId"] != body.datasetId:
            return err(409, "dataset_mismatch", "A conversation is bound to one dataset; start a new conversation to switch.")
        # under the thread lock: an in-flight cost edit finishes (and writes its state) before the turn starts
        async with turns.lock(body.threadId):
            if turns.running(body.threadId):
                return err(409, "turn_in_progress", "Wait for the current answer to finish.")
            text = body.message.text
            retry = body.retry and threads.rewind_to_last_user(body.threadId, text)
            if not retry:
                threads.append(body.threadId, body.message.id or "msg_u", "user", [{"type": "text", "text": text}])
            runner = app.state.runner

            async def run(buf: TurnBuffer) -> None:
                recorder = TurnRecorder()

                async def put(ev: dict[str, Any]) -> None:
                    recorder.feed(ev)
                    await buf.append(ev)

                try:
                    async for ev in runner.stream_turn(body.threadId, body.datasetId, text, retry=retry):
                        await put(ev)
                except asyncio.CancelledError:
                    await put({"type": "finish"})      # Stop: the answer so far is kept
                except Exception:  # noqa: BLE001
                    log.exception("runner crashed")
                    await put({"type": "error", "errorText": "Something went wrong on our side.", "code": "internal"})
                    await put({"type": "finish"})
                finally:
                    if recorder.parts or recorder.error:
                        threads.append(body.threadId, recorder.message_id or "msg_a", "assistant", recorder.parts, recorder.metadata)

            buf = turns.start(body.threadId, run)
        return tail_response(buf, 0)

    return app
