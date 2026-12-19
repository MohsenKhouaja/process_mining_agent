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
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from observe.api.runner import TurnRunner
from observe.api.stream import DONE, HEADERS, KEEPALIVE, TurnRecorder, encode
from observe.api.threads import ThreadStore
from observe.config import get_dataset, load_datasets, served_dataset_ids
from observe.results.store import ResultStore

log = logging.getLogger("observe.api")
KEEPALIVE_S = float(os.environ.get("OBSERVE_KEEPALIVE_S", "10"))


class CreateThread(BaseModel):
    datasetId: str


class ChatMessage(BaseModel):
    id: str = ""
    text: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    threadId: str
    datasetId: str
    message: ChatMessage


def err(status: int, code: str, message: str = "") -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message or code}}, status_code=status, headers={"x-observe-wire": "1"})


def dataset_entry(ds_id: str) -> dict[str, Any]:
    cfg = get_dataset(ds_id)
    d: dict[str, Any] = {"id": ds_id, "title": cfg.title, "shortTitle": cfg.short, "description": cfg.description,
                         "attribution": cfg.attribution, "defaultUnitLabel": cfg.unit_label,
                         "kind": "real" if ds_id.startswith("bpic") else "simulated"}
    d.update(cfg.about or {})
    tax = cfg.prepared_dir / "taxonomy.json"
    if tax.exists():
        t = json.loads(tax.read_text())
        d["facts"] = {"events": t["n_events"], "objects": sum(o["count"] for o in t["object_types"]),
                      "activities": len(t["activities"]), "from": (t["time_span"]["from"] or "")[:10], "to": (t["time_span"]["to"] or "")[:10]}
    return d


def create_app(*, runner: TurnRunner | None = None, data_dir: Path | str | None = None,
               dataset_ids: list[str] | None = None, secret: str | None = None, results: ResultStore | None = None,
               health: Any = None) -> FastAPI:
    data = Path(data_dir or os.environ.get("OBSERVE_STATE_DIR", "./state"))
    data.mkdir(parents=True, exist_ok=True)
    ids = dataset_ids or served_dataset_ids()
    shared = secret if secret is not None else os.environ.get("OBSERVE_SHARED_SECRET") or None
    threads = ThreadStore(data / "threads.sqlite")
    store = results or ResultStore(data / "results.sqlite")
    in_progress: set[str] = set()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with AsyncExitStack() as stack:
            app.state.health = health
            if runner is None:
                from observe.api.agent import build_agent

                agent = await build_agent(stack, data, ids, store)
                app.state.runner, app.state.health = agent.runner, agent.health
            else:
                app.state.runner = runner
            store.purge()
            yield

    app = FastAPI(title="ContextPath Observe API", lifespan=lifespan)
    app.state.runner, app.state.health = runner, health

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
        return {**t, "messages": threads.messages(thread_id)}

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

    @app.post("/api/chat")
    async def chat(body: ChatRequest, request: Request):
        t = threads.get(body.threadId)
        if not t:
            return err(404, "thread_not_found")
        if t["datasetId"] != body.datasetId:
            return err(409, "dataset_mismatch", "A conversation is bound to one dataset; start a new conversation to switch.")
        if body.threadId in in_progress:
            return err(409, "turn_in_progress", "Wait for the current answer to finish.")
        in_progress.add(body.threadId)
        threads.append(body.threadId, body.message.id or "msg_u", "user", [{"type": "text", "text": body.message.text}])
        queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()
        recorder = TurnRecorder()

        async def produce() -> None:
            try:
                async for ev in app.state.runner.stream_turn(body.threadId, body.datasetId, body.message.text):
                    recorder.feed(ev)
                    await queue.put(ev)
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                log.exception("runner crashed")
                ev = {"type": "error", "errorText": "Something went wrong on our side.", "code": "internal"}
                recorder.feed(ev)
                await queue.put(ev)
                await queue.put({"type": "finish"})
            finally:
                if recorder.parts or recorder.error:
                    threads.append(body.threadId, recorder.message_id or "msg_a", "assistant", recorder.parts, recorder.metadata)
                await queue.put(None)

        task = asyncio.create_task(produce())

        async def gen() -> AsyncIterator[bytes]:
            try:
                while True:
                    try:
                        ev = await asyncio.wait_for(queue.get(), timeout=KEEPALIVE_S)
                    except asyncio.TimeoutError:
                        yield KEEPALIVE
                        continue
                    if ev is None:
                        break
                    yield encode(ev)
                yield DONE
            finally:
                if not task.done():
                    task.cancel()
                    try:
                        await task
                    except (asyncio.CancelledError, Exception):  # noqa: BLE001
                        pass
                in_progress.discard(body.threadId)

        return StreamingResponse(gen(), media_type="text/event-stream", headers=HEADERS)

    return app
