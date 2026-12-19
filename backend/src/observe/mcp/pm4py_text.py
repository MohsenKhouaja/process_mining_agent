"""Make pm4py server replies readable for a business model: prose out of JSON, durations in days, placeholders dropped."""
from __future__ import annotations

import json
import re
from typing import Any

UNASSIGNED = "(unassigned)"


def readable(text: str) -> str:
    """Server replies are JSON; abstract_* tools wrap prose in {"content": ...}. Return the prose, or the JSON pretty-printed."""
    try:
        data = json.loads(text)
    except ValueError:
        return text
    if isinstance(data, dict) and isinstance(data.get("content"), str):
        # abstract_* replies carry the prose plus bookkeeping (approx_tokens, truncated, source_handle, tool)
        return data["content"].strip() + ("\n[pm4py truncated this text]" if data.get("truncated") else "")
    return json.dumps(_strip_unassigned(data), indent=1, ensure_ascii=False)


def _strip_unassigned(x: Any) -> Any:
    if isinstance(x, list):
        return [_strip_unassigned(v) for v in x if v != UNASSIGNED]
    if isinstance(x, dict):
        return {k: _strip_unassigned(v) for k, v in x.items()}
    return x


def drop_unassigned(text: str) -> str:
    """Lines naming the "(unassigned)" placeholder are not about a person or team; drop them and say how many."""
    lines = text.splitlines()
    kept = [ln for ln in lines if UNASSIGNED not in ln]
    gone = len(lines) - len(kept)
    if not gone:
        return text
    return "\n".join(kept) + (f"\n[{gone} line(s) about events with no recorded resource dropped: "
                              f"{UNASSIGNED} is a placeholder, not a person or a finding.]")


def dur(sec: float) -> str:
    if sec >= 86400:
        return f"{sec / 86400:.1f} d"
    if sec >= 3600:
        return f"{sec / 3600:.1f} h"
    if sec >= 60:
        return f"{sec / 60:.0f} min"
    return f"{sec:.0f} s"


_SECONDS = re.compile(r"(AVG|STD):\s*([0-9]+(?:\.[0-9]+)?)\s*s\b")
_PERF = re.compile(r"performance\s*=\s*([0-9]+(?:\.[0-9]+)?)")


def humanize_durations(text: str) -> str:
    """pm4py prose writes durations as raw seconds; rewrite them as minutes / hours / days."""
    text = _SECONDS.sub(lambda m: f"{m.group(1)}: {dur(float(m.group(2)))}", text)
    return _PERF.sub(lambda m: f"mean time = {dur(float(m.group(1)))}", text)


def tidy(text: str) -> str:
    return humanize_durations(drop_unassigned(readable(text)))
