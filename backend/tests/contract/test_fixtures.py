"""The committed fixture streams must equal what the real graph + tools emit (ids masked), and replay through the API byte for byte."""
import json

import httpx
import pytest

from observe.api.app import create_app
from observe.fixtures import FIXTURE_DIR, SCHEMA_DIR, build_deps, normalize, run_scenario, scenarios
from observe.charts.spec import ChartBlock, ChartSpec

pytestmark = pytest.mark.golden


def load(name):
    return [json.loads(line) for line in (FIXTURE_DIR / f"{name}.jsonl").read_text().splitlines()]


@pytest.fixture(scope="module")
def deps(tmp_path_factory):
    import os

    os.environ["OPENROUTER_MODEL"] = "anthropic/claude-haiku-5.5"
    return build_deps(tmp_path_factory.mktemp("fx"))


@pytest.mark.parametrize("name", list(scenarios()))
async def test_fixture_matches_what_the_backend_emits(deps, name):
    assert normalize(await run_scenario(name, deps)) == load(name)


@pytest.mark.parametrize("name", list(scenarios()))
async def test_api_replays_fixture_as_identical_sse_events(tmp_path, name):
    events = load(name)

    class Replay:
        async def stream_turn(self, *a, **kw):
            for e in events:
                yield e

    app = create_app(runner=Replay(), data_dir=tmp_path, dataset_ids=["om"])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        tid = (await c.post("/api/threads", json={"datasetId": "om"})).json()["threadId"]
        r = await c.post("/api/chat", json={"threadId": tid, "datasetId": "om", "message": {"text": "x"}})
    got = [json.loads(b[6:]) for b in r.text.split("\n\n") if b.startswith("data: ") and b != "data: [DONE]"]
    assert got == events


def test_every_chart_block_in_fixtures_validates_against_the_spec_model():
    n = 0
    for name in scenarios():
        for e in load(name):
            if e["type"] != "tool-output-available":
                continue
            o = e["output"]
            blocks = o.get("blocks") or ([o["block"]] if o.get("kind") == "chart" else [])
            for b in blocks:
                if b["status"] != "invalid":
                    ChartBlock.model_validate(b)
                    n += 1
    assert n >= 15


def test_schemas_are_exported_and_current():
    assert json.loads((SCHEMA_DIR / "chart_spec.json").read_text()) == ChartSpec.model_json_schema()
    assert json.loads((SCHEMA_DIR / "chart_block.json").read_text()) == ChartBlock.model_json_schema()
