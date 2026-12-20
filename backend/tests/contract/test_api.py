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

    async def stream_turn(self, thread_id, dataset_id, text, retry=False):
        self.calls.append((thread_id, dataset_id, text, retry))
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
        async def stream_turn(self, *a, **kw):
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


def events_of(body: str):
    return [json.loads(f) for f in parse_sse(body) if f != "[DONE]"]


async def test_a_turn_is_split_into_slices_and_reattached_without_losing_events(tmp_path, monkeypatch):
    monkeypatch.setattr("observe.api.app.SLICE_S", 0.12)
    app = make(tmp_path, FakeRunner(delay=0.03))
    got, done = [], False
    async with client(app) as c:
        tid = await new_thread(c)
        r = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"id": "m1", "text": "hello"}})
        for _ in range(50):
            evs = events_of(r.text)
            cont = [e for e in evs if e["type"] == "data-continue"]
            got += [e for e in evs if e["type"] != "data-continue"]
            if r.text.rstrip().endswith("data: [DONE]"):
                done = True
                break
            assert cont and cont[-1]["data"]["from"] == len(got)        # each slice says where to pick up
            r = await c.get(f"/api/threads/{tid}/stream", params={"from": len(got)})
        msgs = (await c.get(f"/api/threads/{tid}")).json()
    assert done and got == FIXTURE_TURN
    assert msgs["running"] is False and [m["role"] for m in msgs["messages"]] == ["user", "assistant"]


async def test_reattach_replays_from_any_index_and_is_204_without_a_turn(tmp_path):
    async with client(make(tmp_path)) as c:
        tid = await new_thread(c)
        assert (await c.get(f"/api/threads/{tid}/stream")).status_code == 204
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "x"}})
        r = await c.get(f"/api/threads/{tid}/stream", params={"from": 10})
    assert events_of(r.text) == FIXTURE_TURN[10:] and r.text.rstrip().endswith("[DONE]")


async def test_a_turn_runs_on_when_nobody_is_listening_and_reports_running(tmp_path, monkeypatch):
    monkeypatch.setattr("observe.api.app.SLICE_S", 0.05)
    app = make(tmp_path, FakeRunner(delay=0.03))
    async with client(app) as c:
        tid = await new_thread(c)
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "x"}})   # first slice only
        assert (await c.get(f"/api/threads/{tid}")).json()["running"] is True
        await asyncio.sleep(0.8)                                                                        # nobody tails
        t = (await c.get(f"/api/threads/{tid}")).json()
    assert t["running"] is False and t["messages"][1]["parts"][-1] == {"type": "text", "text": "Hello world"}


async def test_cancel_stops_the_turn_keeps_the_partial_answer_and_frees_the_thread(tmp_path, monkeypatch):
    monkeypatch.setattr("observe.api.app.SLICE_S", 0.05)
    app = make(tmp_path, FakeRunner(delay=0.05))
    async with client(app) as c:
        tid = await new_thread(c)
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "x"}})
        await asyncio.sleep(0.2)                     # a tool step has started
        assert (await c.post(f"/api/threads/{tid}/cancel")).json() == {"cancelled": True}
        r = await c.get(f"/api/threads/{tid}/stream")
        t = (await c.get(f"/api/threads/{tid}")).json()
        again = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "y"}})
    evs = events_of(r.text)
    assert evs[-1] == {"type": "finish"} and len(evs) < len(FIXTURE_TURN) + 1
    assert t["running"] is False and again.status_code == 200
    assert t["messages"][-1]["role"] == "assistant" and t["messages"][-1]["parts"][0]["toolName"] == "run_sql"


async def test_retry_replaces_the_failed_exchange_instead_of_repeating_the_question(tmp_path):
    failing = [{"type": "start", "messageId": "m"}, {"type": "error", "errorText": "down", "code": "provider_unavailable"}, {"type": "finish"}]
    runner = FakeRunner(events=failing)
    async with client(make(tmp_path, runner)) as c:
        tid = await new_thread(c)
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"id": "u1", "text": "Where?"}})
        runner.events = FIXTURE_TURN
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "retry": True, "message": {"id": "u2", "text": "Where?"}})
        msgs = (await c.get(f"/api/threads/{tid}")).json()["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant"] and "error" not in msgs[1]["metadata"]
    assert runner.calls[-1][3] is True


async def test_retry_with_other_text_is_a_normal_question(tmp_path):
    runner = FakeRunner()
    async with client(make(tmp_path, runner)) as c:
        tid = await new_thread(c)
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "a"}})
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "retry": True, "message": {"text": "b"}})
        msgs = (await c.get(f"/api/threads/{tid}")).json()["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant", "user", "assistant"] and runner.calls[-1][3] is False


async def test_old_results_survive_a_restart(tmp_path):
    import time

    from observe.results.store import ResultStore

    store = ResultStore(tmp_path / "results.sqlite")
    rid = store.put("th_old", "om", ["n"], ["INTEGER"], [[1]], total=1, source={})
    store._db.execute("update results set created_at = ?", (time.time() - 400 * 24 * 3600,))
    store._db.commit()
    app = make(tmp_path, results=store)
    async with app.router.lifespan_context(app):
        async with client(app) as c:
            r = await c.get(f"/api/results/{rid}", params={"threadId": "th_old"})
    assert r.status_code == 200


async def test_datasets_kind_comes_from_the_registry(tmp_path):
    async with client(make(tmp_path)) as c:
        d = {x["id"]: x["kind"] for x in (await c.get("/api/datasets")).json()["datasets"]}
    assert d == {"om": "simulated", "p2p": "simulated"}


async def test_a_question_sent_during_a_cost_edit_waits_for_the_edit(tmp_path):
    log = []

    class SlowWhatIf:
        async def run(self, *a, **kw):
            log.append("edit-start")
            await asyncio.sleep(0.3)
            log.append("edit-end")
            return {"kind": "cost", "action": "estimate", "blocks": []}

    class Logging(FakeRunner):
        async def stream_turn(self, *a, **kw):
            log.append("turn-start")
            async for ev in super().stream_turn(*a, **kw):
                yield ev

    async with client(make(tmp_path, Logging(), whatif=SlowWhatIf())) as c:
        tid = await new_thread(c)
        edit = asyncio.create_task(c.post(f"/api/threads/{tid}/cost", json={"toolCallId": "c", "objectType": "orders", "automateActivities": ["pay order"]}))
        await asyncio.sleep(0.05)
        chat = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "next"}})
        assert (await edit).status_code == 200
    assert chat.status_code == 200
    assert log == ["edit-start", "edit-end", "turn-start"]


async def test_cancel_returns_once_the_turn_has_stopped_so_asking_again_works_at_once(tmp_path, monkeypatch):
    monkeypatch.setattr("observe.api.app.SLICE_S", 0.05)

    class SlowToStop(FakeRunner):
        async def stream_turn(self, *a, **kw):
            try:
                async for ev in super().stream_turn(*a, **kw):
                    yield ev
            except asyncio.CancelledError:
                await asyncio.sleep(0.3)        # e.g. an MCP call that takes a moment to unwind
                raise

    async with client(make(tmp_path, SlowToStop(delay=0.05))) as c:
        tid = await new_thread(c)
        await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "x"}})
        await asyncio.sleep(0.15)
        assert (await c.post(f"/api/threads/{tid}/cancel")).json() == {"cancelled": True}
        again = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "y"}})
    assert again.status_code == 200


async def test_reattach_names_its_turn_so_a_newer_turn_is_never_mixed_in(tmp_path, monkeypatch):
    monkeypatch.setattr("observe.api.app.SLICE_S", 0.05)
    async with client(make(tmp_path, FakeRunner(delay=0.03))) as c:
        tid = await new_thread(c)
        first = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "a"}})
        old = first.headers["x-observe-turn"]
        cont = [e for e in events_of(first.text) if e["type"] == "data-continue"][-1]
        assert cont["data"]["turn"] == old
        await asyncio.sleep(0.8)                                   # turn 1 ends
        second = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "b"}})
        new = second.headers["x-observe-turn"]
        assert new != old
        stale = await c.get(f"/api/threads/{tid}/stream", params={"from": 5, "turn": old})
        fresh = await c.get(f"/api/threads/{tid}/stream", params={"from": 5, "turn": new})
        any_turn = await c.get(f"/api/threads/{tid}/stream", params={"from": 0})
    assert stale.status_code == 204
    assert fresh.status_code == 200 and fresh.headers["x-observe-turn"] == new
    assert any_turn.headers["x-observe-turn"] == new
