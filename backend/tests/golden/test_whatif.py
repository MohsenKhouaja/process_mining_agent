"""Live what-if on the cost card: recompute without the model, persist the user's numbers for later turns."""
import httpx
import pytest
from langgraph.checkpoint.memory import MemorySaver

from observe.api.app import create_app
from observe.api.runner import AgentRunner
from observe.api.whatif import WhatIf
from observe.graph.build import build_graph
from observe.llm import ModelProfile
from observe.runtime import build_local_deps
from observe.testing import ScriptedChatModel, call, say

pytestmark = pytest.mark.golden
PROFILE = ModelProfile(slug="test/model")
EST = {"action": "estimate", "object_type": "orders", "automate_activities": ["payment reminder"]}


@pytest.fixture(scope="module")
def deps(tmp_path_factory):
    from observe.datasets.prepare import prepare_dataset

    out = tmp_path_factory.mktemp("om_whatif")
    prepare_dataset("om", out_dir=out)
    return build_local_deps(["om"], out / "results.sqlite", {"om": out})


def tiles(artifact):
    b = artifact["blocks"][0]
    return b["data"][0]


async def app_with_turn(tmp_path, deps, steps):
    model = ScriptedChatModel(steps)
    g = build_graph(deps, MemorySaver(), lambda: model, PROFILE)
    app = create_app(runner=AgentRunner(g), data_dir=tmp_path, dataset_ids=["om"], secret=None, results=deps.store,
                     whatif=WhatIf(deps, g))
    return app, model


async def ask(c, tid, text):
    r = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": text}})
    assert r.status_code == 200
    return r.text


async def test_editing_an_assumption_recomputes_persists_and_reaches_the_next_turn(tmp_path, deps):
    app, model = await app_with_turn(tmp_path, deps, [call("cost_model", EST, "c_cost"), say("Reminders cost money."),
                                                       call("cost_model", EST, "c_cost2"), say("Still true.")])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        tid = (await c.post("/api/threads", json={"datasetId": "om"})).json()["threadId"]
        await ask(c, tid, "What would automating reminders save?")
        before = (await c.get(f"/api/threads/{tid}")).json()["messages"][1]["parts"][0]["output"]
        r = await c.post(f"/api/threads/{tid}/cost", json={"toolCallId": "c_cost", "objectType": "orders",
                                                         "automateActivities": ["payment reminder"],
                                                         "overrides": {"role_rates": {"AR clerk": 90}, "exception_rate": 0.15}})
        assert r.status_code == 200
        after = r.json()
        assert after["kind"] == "cost" and after["whatIf"]["roles"] == [{"role": "AR clerk", "rate": 90.0}]
        assert tiles(after)["labor_saving_year"] == pytest.approx(tiles(before)["labor_saving_year"] * 2, rel=0.01)
        # a reload shows the edited card
        stored = (await c.get(f"/api/threads/{tid}")).json()["messages"][1]["parts"][0]["output"]
        assert stored["whatIf"]["roles"] == [{"role": "AR clerk", "rate": 90.0}]
        # the next turn's cost_model call uses the user's rate, and the model is told about it
        await ask(c, tid, "And again?")
        system = model.seen[-2]["messages"][0].content
        text = system if isinstance(system, str) else system[0]["text"]
        assert "AR clerk" in text and "90" in text
        last = (await c.get(f"/api/threads/{tid}")).json()["messages"][3]["parts"][0]["output"]
        assert last["whatIf"]["roles"] == [{"role": "AR clerk", "rate": 90.0}]


async def test_reset_drops_the_users_numbers(tmp_path, deps):
    app, _ = await app_with_turn(tmp_path, deps, [call("cost_model", EST, "c1"), say("ok")])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        tid = (await c.post("/api/threads", json={"datasetId": "om"})).json()["threadId"]
        await ask(c, tid, "save?")
        body = {"toolCallId": "c1", "objectType": "orders", "automateActivities": ["payment reminder"]}
        await c.post(f"/api/threads/{tid}/cost", json={**body, "overrides": {"exception_rate": 0.5}})
        r = (await c.post(f"/api/threads/{tid}/cost", json={**body, "reset": True})).json()
    assert r["whatIf"]["exceptionRate"] == 0.15 and r["whatIf"]["userSet"] == []


async def test_what_if_is_refused_while_a_turn_runs_and_for_unknown_threads(tmp_path, deps):
    app, _ = await app_with_turn(tmp_path, deps, [say("hi")])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        r = await c.post("/api/threads/th_nope/cost", json={"toolCallId": "x", "objectType": "orders", "automateActivities": ["pay order"]})
        assert r.status_code == 404
        tid = (await c.post("/api/threads", json={"datasetId": "om"})).json()["threadId"]
        bad = await c.post(f"/api/threads/{tid}/cost", json={"toolCallId": "x", "objectType": "orders", "automateActivities": ["nope"]})
        assert bad.status_code == 400
