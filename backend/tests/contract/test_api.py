"""API contract tests with a fake runner (no model, no MCP): endpoints, SSE framing, errors, persistence."""
import asyncio
import json

import httpx
import pytest

from observe.api.app import create_app

FIXTURE_TURN = [
    {"type": "start", "messageId": "msg_a_1"},
    {"type": "start-step"},
    {"type": "tool-input-start", "toolCallId": "c1", "toolName": "run_sql"},
    {"type": "tool-input-available", "toolCallId": "c1", "toolName": "run_sql", "input": {"query": "select 1", "purpose": "x"}},
    {"type": "tool-output-available", "toolCallId": "c1", "output": {"kind": "sql", "status": "ok"}},
    {"type": "finish-step"},
    {"type": "start-step"},
    {"type": "text-start", "id": "t_1"},
    {"type": "text-delta", "id": "t_1", "delta": "Hello "},
    {"type": "text-delta", "id": "t_1", "delta": "world"},
    {"type": "text-end", "id": "t_1"},
    {"type": "finish-step"},
    {"type": "data-usage", "data": {"llmCalls": 2, "toolCalls": 1, "inputTokens": 10, "outputTokens": 5, "costUsd": 0.001, "limitHit": None, "model": "m"}},
    {"type": "finish"},
]


class FakeRunner:
    def __init__(self, events=FIXTURE_TURN, delay=0.0):
        self.events, self.delay, self.calls = events, delay, []

    async def stream_turn(self, thread_id, dataset_id, text):
        self.calls.append((thread_id, dataset_id, text))
        for ev in self.events:
            if self.delay:
                await asyncio.sleep(self.delay)
            yield ev


def make(tmp_path, runner=None, secret=None, **kw):
    return create_app(runner=runner or FakeRunner(), data_dir=tmp_path, dataset_ids=["om", "p2p"], secret=secret, **kw)


def client(app):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")


def parse_sse(body: str):
    out = []
    for block in body.split("\n\n"):
        if block.startswith("data: "):
            out.append(block[6:])
    return out


async def new_thread(c, ds="om"):
    r = await c.post("/api/threads", json={"datasetId": ds})
    assert r.status_code == 201
    return r.json()["threadId"]


async def test_datasets_lists_the_registry_with_default(tmp_path):
    async with client(make(tmp_path)) as c:
        r = await c.get("/api/datasets")
    d = r.json()
    assert r.headers["x-observe-wire"] == "1" and d["defaultId"] == "om"
    assert [x["id"] for x in d["datasets"]] == ["om", "p2p"]
    assert d["datasets"][0]["defaultUnitLabel"].startswith("per item") and "CC BY 4.0" in d["datasets"][0]["attribution"]


async def test_thread_is_bound_to_a_dataset(tmp_path):
    async with client(make(tmp_path)) as c:
        tid = await new_thread(c)
        assert (await c.get(f"/api/threads/{tid}")).json()["datasetId"] == "om"
        assert (await c.post("/api/threads", json={"datasetId": "nope"})).status_code == 404
        r = await c.post("/api/chat", json={"threadId": tid, "datasetId": "p2p", "message": {"id": "u", "text": "hi"}})
        assert r.status_code == 409 and r.json()["error"]["code"] == "dataset_mismatch"
        assert (await c.post("/api/chat", json={"threadId": "th_none", "datasetId": "om", "message": {"text": "hi"}})).status_code == 404


async def test_chat_streams_the_exact_events_with_contract_headers_and_done(tmp_path):
    async with client(make(tmp_path)) as c:
        tid = await new_thread(c)
        r = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"id": "m1", "text": "hello"}})
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/event-stream")
    assert r.headers["x-vercel-ai-ui-message-stream"] == "v1" and r.headers["x-observe-wire"] == "1"
    assert r.headers["cache-control"].startswith("no-cache")
    frames = parse_sse(r.text)
    assert frames[-1] == "[DONE]"
    assert [json.loads(f) for f in frames[:-1]] == FIXTURE_TURN


async def test_history_reload_rebuilds_text_and_tool_parts(tmp_path):
    async with client(make(tmp_path)) as c:
        tid = await new_thread(c)
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"id": "m1", "text": "hello"}})
        msgs = (await c.get(f"/api/threads/{tid}")).json()["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant"]
    parts = msgs[1]["parts"]
    assert parts[0] == {"type": "tool", "toolCallId": "c1", "toolName": "run_sql", "state": "output-available",
                        "input": {"query": "select 1", "purpose": "x"}, "output": {"kind": "sql", "status": "ok"}}
    assert parts[1] == {"type": "text", "text": "Hello world"}
    assert msgs[1]["metadata"]["usage"]["costUsd"] == 0.001


async def test_second_concurrent_turn_on_a_thread_is_409(tmp_path):
    app = make(tmp_path, FakeRunner(delay=0.05))
    async with client(app) as c:
        tid = await new_thread(c)
        body = {"threadId": tid, "datasetId": "om", "message": {"id": "m", "text": "x"}}
        first = asyncio.create_task(c.post("/api/chat", json=body))
        await asyncio.sleep(0.1)
        second = await c.post("/api/chat", json=body)
        await first
    assert second.status_code == 409 and second.json()["error"]["code"] == "turn_in_progress"


async def test_keepalive_comments_flow_while_the_graph_is_quiet(tmp_path, monkeypatch):
    monkeypatch.setattr("observe.api.app.KEEPALIVE_S", 0.05)
    app = make(tmp_path, FakeRunner(events=FIXTURE_TURN[:3] + FIXTURE_TURN[-1:], delay=0.12))
    async with client(app) as c:
        tid = await new_thread(c)
        r = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "x"}})
    assert ": ka" in r.text


async def test_shared_secret_protects_api_but_not_healthz(tmp_path):
    app = make(tmp_path, secret="s3cret", health=lambda: asyncio.sleep(0, {"pm4py": "up"}))
    async with client(app) as c:
        assert (await c.get("/api/datasets")).status_code == 401
        assert (await c.get("/api/datasets", headers={"x-observe-secret": "wrong"})).status_code == 401
        assert (await c.get("/api/datasets", headers={"x-observe-secret": "s3cret"})).status_code == 200
        h = await c.get("/api/healthz")
        assert h.status_code == 200 and h.json() == {"ok": True, "mcp": {"pm4py": "up"}}


async def test_results_endpoint_is_thread_scoped_and_paged(tmp_path):
    from observe.results.store import ResultStore

    store = ResultStore(tmp_path / "x.sqlite")
    rid = store.put("th_a", "om", ["n"], ["INTEGER"], [[i] for i in range(10)], total=10, source={})
    async with client(make(tmp_path, results=store)) as c:
        ok = (await c.get(f"/api/results/{rid}", params={"threadId": "th_a", "offset": 2, "limit": 3})).json()
        assert ok["rows"] == [{"n": 2}, {"n": 3}, {"n": 4}] and ok["total"] == 10 and ok["columns"] == [{"key": "n", "type": "INTEGER"}]
        miss = await c.get(f"/api/results/{rid}", params={"threadId": "th_b"})
        assert miss.status_code == 404 and miss.json()["error"]["code"] == "result_not_found"


async def test_a_crashing_runner_becomes_an_error_event_then_finish(tmp_path):
    class Boom:
        async def stream_turn(self, *a):
            yield {"type": "start", "messageId": "m"}
            raise RuntimeError("kaboom")

    async with client(make(tmp_path, Boom())) as c:
        tid = await new_thread(c)
        r = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "x"}})
    evs = [json.loads(f) for f in parse_sse(r.text)[:-1]]
    assert [e["type"] for e in evs] == ["start", "error", "finish"] and evs[1]["code"] == "internal"
    assert "kaboom" not in r.text


async def test_history_summaries_cover_only_the_ids_asked_for(tmp_path):
    async with client(make(tmp_path)) as c:
        a, b, other = await new_thread(c), await new_thread(c, "p2p"), await new_thread(c)
        await c.post("/api/chat", json={"threadId": a, "datasetId": "om", "message": {"id": "u1", "text": "Where do orders wait the longest? " * 8}})
        await c.post("/api/chat", json={"threadId": b, "datasetId": "p2p", "message": {"id": "u2", "text": "Duplicate payments?"}})
        r = await c.get("/api/threads", params={"ids": f"{a},{b},th_missing"})
    got = {t["threadId"]: t for t in r.json()["threads"]}
    assert set(got) == {a, b}                                   # unknown ids skipped, the third thread stays private
    assert other not in got
    assert got[b]["title"] == "Duplicate payments?" and got[b]["datasetId"] == "p2p"
    assert got[a]["title"].endswith("…") and len(got[a]["title"]) <= 80
    assert got[a]["messageCount"] == 2 and got[a]["updatedAt"] >= got[a]["createdAt"]


async def test_listing_without_ids_returns_nothing(tmp_path):
    async with client(make(tmp_path)) as c:
        await new_thread(c)
        assert (await c.get("/api/threads")).json() == {"threads": []}
