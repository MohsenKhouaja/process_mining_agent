"""SSE encoding and the recorder that rebuilds message parts from the streamed events."""
from __future__ import annotations

import json
from typing import Any

WIRE = "1"
HEADERS = {
    "cache-control": "no-cache, no-transform",
    "x-vercel-ai-ui-message-stream": "v1",
    "x-observe-wire": WIRE,
    "x-accel-buffering": "no",
    "connection": "keep-alive",
}
KEEPALIVE = b": ka\n\n"
DONE = b"data: [DONE]\n\n"


def encode(ev: dict[str, Any]) -> bytes:
    return b"data: " + json.dumps(ev, ensure_ascii=False, separators=(",", ":")).encode() + b"\n\n"


class TurnRecorder:
    """Folds a turn's events into assistant-ui-compatible message parts for reloads."""

    def __init__(self) -> None:
        self.message_id = ""
        self.parts: list[dict[str, Any]] = []
        self.usage: dict[str, Any] | None = None
        self.error: dict[str, Any] | None = None
        self._text: dict[str, dict[str, Any]] = {}
        self._tools: dict[str, dict[str, Any]] = {}

    def feed(self, ev: dict[str, Any]) -> None:
        t = ev.get("type")
        if t == "start":
            self.message_id = ev.get("messageId", "")
        elif t == "text-start":
            p = {"type": "text", "text": ""}
            self._text[ev["id"]] = p
            self.parts.append(p)
        elif t == "text-delta" and ev["id"] in self._text:
            self._text[ev["id"]]["text"] += ev["delta"]
        elif t == "tool-input-start":
            p = {"type": "tool", "toolCallId": ev["toolCallId"], "toolName": ev["toolName"], "state": "input-streaming", "input": None}
            self._tools[ev["toolCallId"]] = p
            self.parts.append(p)
        elif t == "tool-input-available":
            p = self._tools.get(ev["toolCallId"])
            if p is None:
                p = {"type": "tool", "toolCallId": ev["toolCallId"], "toolName": ev["toolName"]}
                self._tools[ev["toolCallId"]] = p
                self.parts.append(p)
            p.update(input=ev["input"], state="input-available")
        elif t == "tool-output-available" and ev["toolCallId"] in self._tools:
            self._tools[ev["toolCallId"]].update(output=ev["output"], state="output-available")
        elif t == "tool-output-error" and ev["toolCallId"] in self._tools:
            self._tools[ev["toolCallId"]].update(errorText=ev["errorText"], state="output-error")
        elif t == "data-todos":
            self.parts = [p for p in self.parts if p.get("type") != "todos"]
            self.parts.insert(0, {"type": "todos", "todos": ev["data"]["todos"]})
        elif t == "data-usage":
            self.usage = ev["data"]
        elif t == "error":
            self.error = {"errorText": ev.get("errorText"), "code": ev.get("code")}

    @property
    def metadata(self) -> dict[str, Any]:
        return {k: v for k, v in {"usage": self.usage, "error": self.error}.items() if v}
