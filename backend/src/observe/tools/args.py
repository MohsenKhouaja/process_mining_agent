"""Tool-argument hygiene: strict parsing of the streamed argument text, and a bounded repair for `run_sql`.

Seen in live Haiku runs: the provider hands us *valid* JSON whose `query` value has swallowed the rest of the
call, e.g. `...GROUP BY 1",\\n"purpose": "Measure delay" }`, `...LIMIT 8" purpose="Waiting time"` or
`...order by 1",\\n"purpose">Compare days`, with the `purpose` key itself missing; or `query` ends in one stray
`"`. The repair only acts when the shape is unambiguous (the other key is missing, the tail is short, the stray
quote really is unbalanced) and reports what it changed so the caller can log it."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any

from observe.sql.validate import open_quote

MAX_TAIL = 400          # a swallowed purpose is one line; anything longer is not a tail we understand
PURPOSE_MAX = 120


@dataclass
class ArgFix:
    args: dict[str, Any]
    notes: list[str] = field(default_factory=list)   # what was repaired (empty: untouched)
    problem: str | None = None                       # set when the arguments are still unusable


def parse_strict(raw: str) -> dict[str, Any] | None:
    """The streamed argument text as a JSON object, or None if it is not strictly valid JSON."""
    try:
        v = json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return None
    return v if isinstance(v, dict) else None


def _key_tail(key: str) -> re.Pattern[str]:
    # closing quote of the previous value, optional comma, then the key as JSON (`"k":`), kwarg (`k=`) or XML-ish (`"k">`)
    return re.compile(r'"\s*,?\s*"?' + key + r'"?\s*(?::|=|>)\s*', re.IGNORECASE)


def _split_tail(text: str, key: str) -> tuple[str, str] | None:
    """(text before the swallowed `key`, the swallowed raw value), or None."""
    matches = list(_key_tail(key).finditer(text))
    if not matches:
        return None
    m = matches[-1]
    tail = text[m.end():]
    if len(tail) > MAX_TAIL and key == "purpose":
        return None
    return text[:m.start()], tail


def _clean_tail(v: str) -> str:
    v = re.sub(r"\s*(</parameter>|</invoke>|\})\s*$", "", v.strip()).strip()
    return v


def _strip_stray_quote(q: str) -> tuple[str, bool]:
    s = q.rstrip()
    if open_quote(s) == '"' and s.endswith('"') and open_quote(s[:-1]) is None:
        return s[:-1].rstrip(), True
    return q, False


def repair_run_sql_args(args: Any) -> ArgFix:
    a: dict[str, Any] = dict(args) if isinstance(args, dict) else {}
    notes: list[str] = []
    q, p = a.get("query"), a.get("purpose")

    # purpose came first and swallowed the query
    if (not isinstance(q, str) or not q.strip()) and isinstance(p, str):
        split = _split_tail(p, "query")
        if split:
            p, raw_q = split[0].strip().strip('"'), _clean_tail(split[1])
            q = raw_q.removeprefix('"')
            a["purpose"], a["query"] = p, q
            notes.append("split a swallowed `query` argument out of `purpose`")
    if not isinstance(q, str) or not q.strip():
        return ArgFix(a, notes, "`query` is missing or empty.")

    # query came first and swallowed the purpose
    if not (isinstance(p, str) and p.strip()):
        split = _split_tail(q, "purpose")
        if split:
            q, purpose = split[0], _clean_tail(split[1]).strip('"').strip()
            a["purpose"] = purpose[:PURPOSE_MAX]
            notes.append("split a swallowed `purpose` argument out of `query`")

    q, stripped = _strip_stray_quote(q)
    if stripped:
        notes.append("removed a stray trailing double quote from `query`")
    a["query"] = q.rstrip() if notes else a["query"]

    oq = open_quote(a["query"])
    if oq:
        what = "double quote (\")" if oq == '"' else "single quote (')"
        return ArgFix(a, notes, f"`query` has an unbalanced {what}: a quoted name or string is never closed.")
    return ArgFix(a, notes)
