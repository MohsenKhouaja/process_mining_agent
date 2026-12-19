"""Budgeted, self-describing result preview for the model (never the full rows)."""
from __future__ import annotations

from typing import Any

CELL_CLIP = 500
BUDGET = 12_000


def _cell(v: Any) -> str:
    if v is None:
        return "(null)"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, float):
        s = f"{v:.6f}".rstrip("0").rstrip(".")
        return s or "0"
    s = str(v).replace("\n", " ").replace("|", "¦")
    return s if len(s) <= CELL_CLIP else s[: CELL_CLIP - 1] + "…"


def format_preview(
    columns: list[str], rows: list[list[Any]], total: int | str | None, result_id: str, budget: int = BUDGET
) -> str:
    if not rows:
        return (
            f"0 rows. An empty result is a valid answer; check <ocel_warnings> before retrying. (resultId={result_id})"
        )
    lines = [" | ".join(columns)]
    used = len(lines[0]) + 1
    shown = 0
    for r in rows:
        line = " | ".join(_cell(v) for v in r)
        if used + len(line) + 1 > budget and shown > 0:
            break
        lines.append(line)
        used += len(line) + 1
        shown += 1
    total_s = str(total) if total is not None else str(len(rows))
    lines.append(
        f"[resultId={result_id}; showing {shown} of {total_s} rows. Omitted rows are not missing data: "
        "aggregate, filter, or paginate with LIMIT/OFFSET if you need them.]"
    )
    return "\n".join(lines)
