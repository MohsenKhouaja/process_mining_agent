"""Chart spec (presentation only) + block builder (caps, sort, overflow). Mirrors API_CONTRACT section 4."""
from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ChartType = Literal["stat", "bar", "hbar", "grouped-bar", "stacked-bar", "area", "line", "histogram", "table"]
NumberFormat = Literal["integer", "decimal1", "decimal2", "percent1", "currency0", "days1", "compact"]
CHART_TYPES = {"bar", "hbar", "grouped-bar", "stacked-bar", "area", "line", "histogram"}
CATEGORICAL_CAP, TABLE_CAP, TIME_CAP = 20, 20, 366
NUMERIC_TYPES = re.compile(r"^(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|UHUGEINT|FLOAT|DOUBLE|REAL|DECIMAL.*|INT\d*)$", re.I)
TIMEY_TYPES = re.compile(r"^(DATE|TIMESTAMP.*)$", re.I)
DATE_LIKE = re.compile(r"^\d{4}-\d{2}(-\d{2})?")


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Series(_Strict):
    key: str
    label: str = Field(max_length=60)
    format: NumberFormat | None = None


class Tile(_Strict):
    valueKey: str
    label: str = Field(max_length=60)
    unit: str | None = None
    format: NumberFormat | None = None
    line: Literal["labor", "cash", "count", "time"] | None = None


class Col(_Strict):
    key: str
    label: str = Field(max_length=60)
    format: NumberFormat | None = None


class ChartSpec(_Strict):
    type: ChartType
    title: str = Field(max_length=80)
    resultId: str
    caption: str | None = Field(default=None, max_length=200)
    xKey: str | None = None
    series: list[Series] | None = Field(default=None, min_length=1, max_length=5)
    stack: Literal["absolute", "percent"] | None = None
    tiles: list[Tile] | None = Field(default=None, min_length=1, max_length=6)
    columns: list[Col] | None = Field(default=None, min_length=1, max_length=8)

    @field_validator("resultId")
    @classmethod
    def _rid(cls, v: str) -> str:
        if not re.fullmatch(r"r_[0-9a-f]{10}", v):
            raise ValueError("resultId must look like r_ followed by 10 hex characters")
        return v

    @model_validator(mode="after")
    def _shape(self) -> ChartSpec:
        if self.type in CHART_TYPES:
            if not self.xKey or not self.series:
                raise ValueError(f"{self.type} needs xKey and series")
        elif self.type == "stat":
            if not self.tiles:
                raise ValueError("stat needs tiles")
        elif self.type == "table" and not self.columns:
            raise ValueError("table needs columns")
        if self.stack == "percent" and self.type != "stacked-bar":
            raise ValueError("stack applies to stacked-bar only")
        return self


class Overflow(BaseModel):
    shown: int
    total: int
    totalIsLowerBound: bool = False


class ChartBlock(BaseModel):
    spec: ChartSpec
    status: Literal["ok", "empty", "invalid"]
    data: list[dict[str, Any]] = Field(default_factory=list)
    overflow: Overflow | None = None
    emptyReason: str | None = None
    invalidReason: str | None = None


def _used_keys(s: ChartSpec) -> list[tuple[str, bool]]:
    """(column key, must be numeric)"""
    keys: list[tuple[str, bool]] = []
    if s.xKey:
        keys.append((s.xKey, False))
    keys += [(x.key, True) for x in s.series or []]
    keys += [(t.valueKey, True) for t in s.tiles or []]
    keys += [(c.key, False) for c in s.columns or []]
    return keys


def _is_numeric(i: int, ctype: str, rows: list[list[Any]]) -> bool:
    if NUMERIC_TYPES.match(ctype or ""):
        return True
    vals = [r[i] for r in rows if r[i] is not None]
    return bool(vals) and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in vals)


def _total(total: int | str | None, n_rows: int) -> tuple[int, bool]:
    if total is None:
        return n_rows, False
    if isinstance(total, str):
        digits = re.sub(r"\D", "", total)
        return (int(digits) if digits else n_rows), True
    return int(total), False


def build_block(spec: ChartSpec, columns: list[str], column_types: list[str], rows: list[list[Any]],
                total: int | str | None, ordered: bool, empty_reason: str | None = None) -> ChartBlock:
    def invalid(reason: str) -> ChartBlock:
        return ChartBlock(spec=spec, status="invalid", invalidReason=reason)

    for key, numeric in _used_keys(spec):
        if key not in columns:
            return invalid(f"key '{key}' not in result columns ({', '.join(columns)})")
        if numeric and rows and not _is_numeric(columns.index(key), column_types[columns.index(key)] if column_types else "", rows):
            return invalid(f"key '{key}' must be numeric")
    if not rows:
        return ChartBlock(spec=spec, status="empty", emptyReason=empty_reason or "The query returned no rows.")
    n_total, lower = _total(total, len(rows))
    idx = {c: i for i, c in enumerate(columns)}
    work = [list(r) for r in rows]
    cap: int | None
    t = spec.type
    if t == "stat":
        work, cap = work[:1], None
    elif t == "table":
        cap = TABLE_CAP
    elif t == "histogram":
        cap = 40
    elif t in ("area", "line") and _time_like(spec, idx, column_types, work):
        work.sort(key=lambda r: str(r[idx[spec.xKey]]))  # type: ignore[index]
        cap = TIME_CAP
    else:  # categorical x
        if not ordered and t != "line" and spec.series:
            k = idx[spec.series[0].key]
            work.sort(key=lambda r: (r[k] is None, -(r[k] or 0)))
        cap = CATEGORICAL_CAP
    shown = work if cap is None else work[:cap]
    overflow = None
    if t != "stat" and len(shown) < n_total:
        overflow = Overflow(shown=len(shown), total=n_total, totalIsLowerBound=lower)
    data = [{c: _jsonable(r[i]) for c, i in idx.items()} for r in shown]
    return ChartBlock(spec=spec, status="ok", data=data, overflow=overflow)


def _time_like(spec: ChartSpec, idx: dict[str, int], types: list[str], rows: list[list[Any]]) -> bool:
    i = idx[spec.xKey]  # type: ignore[index]
    if types and TIMEY_TYPES.match(types[i] or ""):
        return True
    return bool(rows) and all(isinstance(r[i], str) and DATE_LIKE.match(r[i]) for r in rows[:5])


def _jsonable(v: Any) -> Any:
    if v is None or isinstance(v, (str, int, float, bool)):
        return v
    return str(v)
