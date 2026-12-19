"""Typed SQL errors: parse the MotherDuck MCP's error text (JSON inside a message) into `SqlError`."""
from __future__ import annotations

import json
import re
from typing import Literal

from pydantic import BaseModel

Kind = Literal["retryable", "transient", "fatal"]
Stage = Literal["structure", "explain", "execute"]

RETRYABLE_TYPES = {
    "ParserException", "BinderException", "CatalogException", "ConversionException",
    "InvalidInputException", "InvalidTypeException", "OutOfRangeException", "SyntaxException",
}
FATAL_TYPES = {"PermissionException", "InternalException", "FatalException"}
CLIP = 300


class SqlError(BaseModel):
    kind: Kind
    stage: Stage
    error_type: str
    message: str
    line: int | None = None
    fragment: str | None = None
    hint: str | None = None

    def to_tool_message(self) -> str:
        parts = [f"SQL {self.stage} error ({self.kind}): {self.message}"]
        if self.fragment:
            parts.append(f"Near: {self.fragment}")
        if self.hint:
            parts.append(f"Hint: {self.hint}")
        parts.append(
            {
                "retryable": "Fix the query and call run_sql again.",
                "transient": "This looks temporary. Try once more with a simpler or narrower query.",
                "fatal": "Do not retry this query; explain the limitation to the user instead.",
            }[self.kind]
        )
        return "\n".join(parts)


def _clip(s: str, n: int = CLIP) -> str:
    s = re.sub(r"\s+", " ", s).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


# Small gotcha map, written for this schema (activity text is case-sensitive, timestamps need date_diff/epoch, ...).
def _gotcha(error_type: str, text: str) -> str | None:
    t = text.lower()
    m = re.search(r"candidate bindings?: (.+?)(?:\n\n|$)", text, re.S)
    if m:
        return "Columns available here: " + _clip(m.group(1), 160).replace('\\"', '"')
    m = re.search(r'did you mean "?([^"\n?]+)"?\?', text)
    if m:
        return f'Did you mean "{_clip(m.group(1), 80)}"?'
    if "no function matches" in t and "date_diff" in t:
        return "date_diff needs three arguments: date_diff('day', start_ts, end_ts); or use epoch(end - start) / 86400."
    if "conversion error" in t:
        return "Cast only values that are numeric; money columns are DOUBLE in the *_current tables."
    if "not found in from clause" in t:
        return "Check the column list in get_schema; activity names are case-sensitive."
    return None


def parse_mcp_error(text: str, stage: Stage) -> SqlError:
    """`text` is the MCP tool-error text, either `Error calling tool 'x': {json}` or plain text."""
    body = text.strip()
    m = re.search(r"\{.*\}", body, re.S)
    err_type, msg = "", body
    if m:
        try:
            d = json.loads(m.group(0))
            msg = str(d.get("error") or body)
            err_type = str(d.get("errorType") or "")
        except json.JSONDecodeError:
            pass
    if not err_type and "timed out" in body.lower():
        return SqlError(kind="transient", stage=stage, error_type="Timeout", message=_clip(re.sub(r"^Error calling tool '[^']*':\s*", "", body)))
    line = None
    fragment = None
    lm = re.search(r"LINE (\d+): ([^\n]*)", msg)
    if lm:
        line, fragment = int(lm.group(1)), lm.group(2).strip()
    first = re.split(r"\n\s*\n|\nLINE \d+:", msg)[0]
    message = _clip(first)
    if err_type in FATAL_TYPES or "read-only" in msg.lower() or "read_only" in msg.lower():
        kind: Kind = "fatal"
    elif err_type in RETRYABLE_TYPES:
        kind = "retryable"
    elif err_type in {"IOException", "ConnectionException", "TransactionException"}:
        kind = "transient"
    else:
        kind = "fatal"
    return SqlError(
        kind=kind, stage=stage, error_type=err_type or "Unknown", message=message,
        line=line, fragment=fragment, hint=_gotcha(err_type, msg),
    )


class SqlFailure(Exception):
    """Raised by the query client; carries the typed `SqlError`."""

    def __init__(self, error: SqlError):
        super().__init__(error.message)
        self.error = error
