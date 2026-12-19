"""Live smoke eval: ask the six questions of one dataset through the real HTTP API, check mechanically.

    python evals/run.py --dataset om --budget 1.00

Spawns uvicorn itself unless OBSERVE_URL is set. Costs real money (reads OPENROUTER_* from .env). Never prints the key.
"""
from __future__ import annotations

import argparse, json, os, re, socket, subprocess, sys, time
from pathlib import Path

import httpx, yaml

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(__file__).resolve().parent / "out"


def money_values(text: str) -> list[float]:
    vals = []
    for m in re.finditer(r"[$€]\s?([\d][\d,]*(?:\.\d+)?)\s?(k|K|m|M|million|thousand)?", text):
        v = float(m.group(1).replace(",", ""))
        mult = {"k": 1e3, "thousand": 1e3, "m": 1e6, "million": 1e6}.get((m.group(2) or "").lower(), 1)
        vals.append(v * mult)
    return vals


DUPLICATE_CLAIM = re.compile(r"paid (more than )?(twice|two times|multiple times)|duplicate[- ]payments?|double[- ]paid|paid again", re.I)
SAME_PAYMENT_EVIDENCE = re.compile(r"retr(y|ies)|same payment|single payment|one payment|one distinct payment|not a (second|duplicate)|logged twice|re-?post", re.I)


def duplicate_claim_unsupported(text: str) -> bool:
    """Saying "paid twice" is only allowed together with the evidence that it is (or is not) a second payment object."""
    return bool(DUPLICATE_CLAIM.search(text)) and not SAME_PAYMENT_EVIDENCE.search(text)


def parse_sse(text: str) -> list[dict]:
    out = []
    for block in text.split("\n\n"):
        for line in block.splitlines():
            if line.startswith("data: ") and line != "data: [DONE]":
                out.append(json.loads(line[6:]))
    return out


def check(q: dict, dataset: str, events: list[dict]) -> tuple[list[str], dict]:
    text = "".join(e.get("delta", "") for e in events if e["type"] == "text-delta")
    tools = [e["toolName"] for e in events if e["type"] == "tool-input-available"]
    usage = next((e["data"] for e in events if e["type"] == "data-usage"), {})
    errs = [e for e in events if e["type"] == "error"]
    fails: list[str] = []
    if errs: fails.append(f"stream error: {errs[0].get('code')}")
    if not text.strip(): fails.append("empty answer")
    if q.get("tools_any") and not set(q["tools_any"]) & set(tools): fails.append(f"none of {q['tools_any']} called (got {tools})")
    for pats in ([q["text_any"]] if q.get("text_any") else []) + ([q["expect"][dataset]] if q.get("expect", {}).get(dataset) else []):
        if not any(re.search(p, text, re.I) for p in pats): fails.append(f"no match for any of {pats}")
    ub = (q.get("money_upper_bound") or {}).get(dataset)
    if ub:
        over = [v for v in money_values(text) if v > ub]
        if over: fails.append(f"money figure above upper bound {ub:,.0f}: {over}")
    if dataset == "p2p" and duplicate_claim_unsupported(text):
        fails.append("claims duplicate/double payment without saying whether a second payment object exists")
    if usage.get("limitHit"): fails.append(f"tool cap hit: {usage['limitHit']}")
    return fails, {"text": text, "tools": tools, "usage": usage, "pm4py": pm4py_trace(events)}


def pm4py_trace(events: list[dict]) -> dict:
    """Which pm4py tools ran (directly or inside run_analysis), and which pm4py calls failed."""
    inputs = {e["toolCallId"]: e for e in events if e["type"] == "tool-input-available"}
    errors = {e["toolCallId"]: e.get("errorText", "") for e in events if e["type"] == "tool-output-error"}
    direct = [{"tool": (i.get("input") or {}).get("tool"), "error": errors.get(cid, "")[:200]}
              for cid, i in inputs.items() if i["toolName"] == "pm4py"]
    engines = []
    for e in events:
        if e["type"] == "tool-output-available" and inputs.get(e["toolCallId"], {}).get("toolName") == "run_analysis":
            out = e.get("output") or {}
            art = out.get("artifact", out) if isinstance(out, dict) else {}
            engines.append(f"{art.get('analysis')}:{art.get('engine')}")
    return {"direct": direct, "analysis_engines": engines}


def load_questions(kind: str, dataset: str) -> list[dict]:
    """The 6 checked eval questions, or a dataset's 4 UI starter questions (asked for review only, no checks)."""
    if kind == "starters":
        reg = yaml.safe_load((ROOT / "backend" / "datasets.yaml").read_text())
        texts = ((reg.get(dataset) or {}).get("about") or {}).get("starterQuestions") or []
        return [{"id": f"s{i}", "text": t} for i, t in enumerate(texts, 1)]
    return yaml.safe_load((Path(__file__).parent / "questions.yaml").read_text())["questions"]


def _trim(x, n: int = 4000):
    """Cap long strings anywhere in a tool payload so a saved trace stays readable."""
    if isinstance(x, str):
        return x[:n]
    if isinstance(x, list):
        return [_trim(v, n) for v in x[:50]]
    if isinstance(x, dict):
        return {k: _trim(v, n) for k, v in x.items()}
    return x


def steps(events: list[dict]) -> list[dict]:
    """Every tool call in order, with its input and its output (or error)."""
    out, by_id = [], {}
    for e in events:
        if e["type"] == "tool-input-available":
            by_id[e["toolCallId"]] = {"tool": e["toolName"], "input": e.get("input"), "output": None, "error": ""}
            out.append(by_id[e["toolCallId"]])
        elif e["type"] == "tool-output-available" and e["toolCallId"] in by_id:
            by_id[e["toolCallId"]]["output"] = _trim(e.get("output"))
        elif e["type"] == "tool-output-error" and e["toolCallId"] in by_id:
            by_id[e["toolCallId"]]["error"] = e.get("errorText", "")[:1000]
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", default="om")
    ap.add_argument("--budget", type=float, default=1.0, help="stop asking once this many USD are spent")
    ap.add_argument("--set", default="evals", choices=["evals", "starters"], help="the 6 checked questions or the dataset's starter questions")
    a = ap.parse_args()
    qs = load_questions(a.set, a.dataset)
    secret = os.environ.get("OBSERVE_SHARED_SECRET", "eval-secret")
    OUT.mkdir(exist_ok=True)
    proc = None
    url = os.environ.get("OBSERVE_URL")
    if not url:
        s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
        env = {**os.environ, "OBSERVE_SHARED_SECRET": secret, "OBSERVE_STATE_DIR": str(OUT / "state")}
        proc = subprocess.Popen([str(ROOT / "backend/.venv/bin/uvicorn"), "observe.api.main:app", "--port", str(port), "--workers", "1"],
                                cwd=ROOT / "backend", env=env, stdout=open(OUT / "server.log", "w"), stderr=subprocess.STDOUT)
        url = f"http://127.0.0.1:{port}"
    OUT.mkdir(exist_ok=True)
    h = {"x-observe-secret": secret}
    spent, rows = 0.0, []
    try:
        with httpx.Client(base_url=url, headers=h, timeout=300) as c:
            for _ in range(90):
                try:
                    if c.get("/api/healthz").json().get("ok"): break
                except httpx.HTTPError: pass
                time.sleep(1)
            for q in qs:
                if spent >= a.budget:
                    rows.append({"id": q["id"], "status": "SKIPPED (budget)"}); continue
                tid = c.post("/api/threads", json={"datasetId": a.dataset}).json()["threadId"]  # fresh thread per question
                r = c.post("/api/chat", json={"threadId": tid, "datasetId": a.dataset, "message": {"text": q["text"]}})
                events = parse_sse(r.text)
                fails, info = check(q, a.dataset, events)
                spent += info["usage"].get("costUsd", 0.0)
                rows.append({"id": q["id"], "question": q["text"], "status": "PASS" if not fails else "FAIL", "fails": fails,
                             "tools": info["tools"], "usage": info["usage"], "pm4py": info["pm4py"], "steps": steps(events),
                             "answer": info["text"]})
                print(f"{q['id']:<18} {rows[-1]['status']}  ${info['usage'].get('costUsd', 0):.4f}  {fails}", flush=True)
    finally:
        if proc: proc.terminate()
    name = f"smoke_{a.dataset}.json" if a.set == "evals" else f"smoke_{a.dataset}_{a.set}.json"
    (OUT / name).write_text(json.dumps({"dataset": a.dataset, "set": a.set, "spent_usd": spent, "results": rows}, indent=2))
    print(f"total spent ${spent:.4f}; wrote evals/out/{name}")
    return 0 if all(r["status"] != "FAIL" for r in rows) else 1


if __name__ == "__main__":
    sys.exit(main())
