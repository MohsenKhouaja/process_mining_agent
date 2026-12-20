"""Canned analyses: deterministic SQL (our code, never model-written) plus pm4py evidence (variants, durations, handover
network, organisational roles, temporal profile, immediate repeats).

Each analysis returns `RawBlock`s; the tool layer stores their rows (resultId) and builds the final ChartBlocks.
Case notion = a `case_events_<object_type>` table from the prepare step (never the raw OCEL).
"""
from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

from observe.config import DatasetConfig
from observe.mcp import pm4py_run
from observe.mcp.duck import QueryResult
from observe.mcp.pm4py_text import UNASSIGNED, dur, readable, tidy
from observe.taxonomy import Taxonomy

AnalysisName = Literal["overview", "variants", "activity_frequency", "throughput", "durations",
                       "bottlenecks", "rework", "resources"]
ANALYSES: tuple[str, ...] = ("overview", "variants", "activity_frequency", "throughput", "durations",
                             "bottlenecks", "rework", "resources")


class SqlRunner(Protocol):
    async def execute(self, sql: str) -> QueryResult: ...


class Pm4pyLike(Protocol):
    async def call_with_log(self, dataset_id: str, case_type: str, tool: str, args: dict[str, Any], timeout: float = ...) -> Any: ...
    async def invoke(self, dataset_id: str, case_type: str, tool: str, args: dict[str, Any], *, need_log: bool, need_ocel: bool,
                     resource_variant: bool = False, timeout: float = ...) -> Any: ...


#: Analyses never wait long on pm4py: its evidence is extra, the SQL charts are the answer.
PM4PY_ANALYSIS_TIMEOUT = 60


@dataclass
class AnalysisParams:
    top_k: int = 8
    period: Literal["week", "month"] = "month"
    min_support: int = 30


@dataclass
class RawBlock:
    spec: dict[str, Any]               # ChartSpec kwargs minus resultId
    columns: list[str]
    types: list[str]
    rows: list[list[Any]]
    total: int | str | None = None
    ordered: bool = True
    empty_reason: str | None = None


@dataclass
class AnalysisOutput:
    analysis: str
    object_type: str
    unit_label: str
    engine: Literal["sql", "pm4py", "mixed"]
    blocks: list[RawBlock]
    digest: list[str] = field(default_factory=list)   # one text paragraph per block, for the model
    next_steps: list[str] = field(default_factory=list)   # the concrete pm4py calls that go deeper than this screen


def unit_label(cfg: DatasetConfig, case_type: str) -> str:
    if case_type == cfg.case_types.default:
        return cfg.unit_label
    return f"per {_noun(case_type)}"


def _noun(case_type: str) -> str:
    n = case_type.replace("_", " ")
    return n[:-1] if n.endswith("s") and not n.endswith("ss") else n


def _ce(t: str) -> str:
    """The case log without cases that contain bogus timestamps."""
    return f"ce as (select * from case_events_{t} where not case_suspect)"


def _f(v: Any, nd: int = 1) -> str:
    return f"{v:,.{nd}f}" if isinstance(v, (int, float)) else str(v)


class AnalysisEngine:
    def __init__(self, runner: SqlRunner, tax: Taxonomy, cfg: DatasetConfig, pm4py: Pm4pyLike | None = None):
        self.run, self.tax, self.cfg, self.pm = runner, tax, cfg, pm4py

    def resolve_case_type(self, analysis: str, object_type: str | None) -> str:
        if object_type:
            if object_type not in self.tax.case_types:
                raise ValueError(
                    f"object_type '{object_type}' is not a case notion for this dataset; choose one of "
                    f"{', '.join(self.tax.case_types)}")
            return object_type
        return self.tax.case_type_for(analysis)

    async def analyse(self, analysis: str, object_type: str | None = None,
                      params: AnalysisParams | None = None) -> AnalysisOutput:
        if analysis not in ANALYSES:
            raise ValueError(f"unknown analysis '{analysis}'; choose one of {', '.join(ANALYSES)}")
        p = params or AnalysisParams()
        p.top_k = max(1, min(int(p.top_k), 20))
        p.min_support = max(1, int(p.min_support))
        t = self.resolve_case_type(analysis, object_type)
        out = await getattr(self, f"_{analysis}")(t, p)
        out.object_type, out.unit_label = t, unit_label(self.cfg, t)
        if self.pm is not None:
            out.next_steps = await self._next_pm4py(analysis, t)
        return out

    async def _next_pm4py(self, analysis: str, t: str) -> list[str]:
        """The pm4py calls that answer "why" behind this screen, written out so the model can make them as they stand."""
        def call(tool: str, args: dict[str, Any] | None = None) -> str:
            a = f", args={json.dumps(args)}" if args else ""
            return f'pm4py(tool="{tool}"{a}, case_type="{t}")'

        if analysis in ("bottlenecks", "durations"):
            r = await self._q(f"""with {_ce(t)}, d as (select epoch(max(ts) - min(ts)) as s from ce group by case_id)
                                  select quantile_cont(s, 0.9) from d""")
            p90 = int(r.rows[0][0] or 0) if r.rows else 0
            if p90 > 0:
                return [f"Which path do the slowest 10% of cases take? {call('filter_case_performance', {'min_seconds': p90, 'max_seconds': 10**10})} "
                        f"returns a log id of those cases; then {call('abstract_variants', {'log_id': '<that log id>', 'include_performance': True})} "
                        "and compare with the usual paths: the steps the slow cases add are where time and money go."]
        if analysis in ("overview", "variants", "rework"):
            return [f"How long does each path take? {call('abstract_variants', {'include_performance': True})} lists the paths with their "
                    "frequency and mean time: a deviation or repeat that adds days is the one worth automating."]
        if analysis == "resources":
            return [f"Who shares the same cases? {call('discover_working_together_network')}; and where work bounces back and forth: "
                    f"{call('discover_subcontracting_network')}. Ping-pong between people is manual coordination worth automating."]
        if analysis in ("activity_frequency", "throughput"):
            return [f"How long between any two steps, and how unpredictable? {call('discover_temporal_profile')}."]
        return []

    # ------------------------------------------------------------------ helpers
    async def _q(self, sql: str) -> QueryResult:
        return await self.run.execute(sql)

    def _out(self, name: str, engine: str, blocks: list[RawBlock], digest: list[str]) -> AnalysisOutput:
        return AnalysisOutput(name, "", "", engine, blocks, digest)  # type: ignore[arg-type]

    async def _pm(self, t: str, tool: str, args: dict[str, Any]) -> dict[str, Any] | None:
        if self.pm is None:
            return None
        try:
            r = await self.pm.call_with_log(self.cfg.id, t, tool, args)
        except Exception:  # noqa: BLE001 - pm4py trouble must never kill an analysis; SQL fallback
            return None
        return None if r.is_error or not r.structured else r.structured

    async def _pm_run(self, t: str, tool: str, args: dict[str, Any]) -> tuple[Any, Any] | None:
        """A pm4py tool plus its read-back, or None on any trouble (the analysis then stays SQL-only)."""
        if self.pm is None:
            return None
        try:
            r, read = await pm4py_run.run(self.pm, self.cfg.id, t, tool, args, timeout=PM4PY_ANALYSIS_TIMEOUT)
        except Exception:  # noqa: BLE001 - pm4py trouble must never kill an analysis
            return None
        return None if r.is_error else (r, read)

    async def _pm_text(self, t: str, tool: str, args: dict[str, Any]) -> str | None:
        """The readable text of a pm4py tool (its read-back when it has one)."""
        got = await self._pm_run(t, tool, args)
        if not got:
            return None
        r, read = got
        if read is not None:
            return None if read.is_error else read.text
        return r.text

    async def _variant_rows(self, t: str, k: int) -> tuple[list[tuple[list[str], int]], int]:
        """Top-k variants and the total variant count (pm4py on the sorted log, SQL fallback)."""
        s = await self._pm(t, "get_variants", {"top_k": k})
        if s and "variants" in s:
            return [(v["trace"], int(v["count"])) for v in s["variants"]], int(s["total_variants"])
        r = await self._q(f"""with {_ce(t)}, tr as (select string_agg(activity, '>' order by seq) trace, count(*) c from ce group by case_id),
                              v as (select trace, count(*) c from tr group by 1)
                              select trace, c, (select count(*) from v) from v order by c desc, trace limit {k}""")
        return [(row[0].split(">"), int(row[1])) for row in r.rows], int(r.rows[0][2]) if r.rows else 0

    # ------------------------------------------------------------------ overview
    async def _overview(self, t: str, p: AnalysisParams) -> AnalysisOutput:
        r = await self._q(f"""
            with {_ce(t)}, tr as (select case_id, string_agg(activity, '>' order by seq) trace, count(*) n, count(distinct activity) d from ce group by 1),
            v as (select trace, count(*) c from tr group by 1)
            select (select count(*) from tr) as cases, (select sum(n) from tr) as events, (select count(*) from v) as variants,
                   round(100 * (1 - (select max(c) from v)::double / (select count(*) from tr)), 1) as deviation_pct,
                   round(100.0 * (select count(*) filter (where n > d) from tr) / (select count(*) from tr), 1) as rework_pct,
                   round((select avg(n) from tr), 1) as mean_events""")
        if not r.rows:
            return self._out("overview", "sql", [RawBlock({"type": "stat", "title": "Overview", "tiles": [{"valueKey": "cases", "label": "Cases"}]}, r.columns, r.column_types, [], empty_reason="No cases.")], ["No cases."])
        cases, events, variants, dev, rew, mean = r.rows[0]
        engine: Literal["sql", "pm4py", "mixed"] = "sql"
        note = ""
        pm = await self._pm(t, "get_variants", {"top_k": 1})
        if pm and "total_variants" in pm:
            engine = "mixed"
            variants = int(pm["total_variants"]) if int(pm["total_variants"]) == int(variants) else variants
            note = "" if int(pm["total_variants"]) == int(r.rows[0][2]) else " (pm4py disagrees; SQL figure shown)"
        stat = RawBlock(
            {"type": "stat", "title": f"Process overview ({self.cfg.short})", "caption": f"Cases are {_noun(t)}s. Deviation = share of cases not on the single most common path.",
             "tiles": [{"valueKey": "cases", "label": f"Cases ({_noun(t)}s)", "format": "integer", "line": "count"},
                       {"valueKey": "events", "label": "Events", "format": "integer", "line": "count"},
                       {"valueKey": "variants", "label": "Distinct paths", "format": "integer", "line": "count"},
                       {"valueKey": "deviation_pct", "label": "Off the standard path", "format": "percent1"},
                       {"valueKey": "rework_pct", "label": "Cases with rework", "format": "percent1"},
                       {"valueKey": "mean_events", "label": "Events per case", "format": "decimal1"}]},
            r.columns, r.column_types, [[cases, events, variants, dev, rew, mean]], total=1)
        se = await self._q(f"""
            with {_ce(t)}, ends as (
              select case_id, arg_min(activity, seq) first_a, arg_max(activity, seq) last_a from ce group by 1)
            select activity, role, count(*) as count from (
              select first_a as activity, 'start' as role from ends union all select last_a, 'end' from ends)
            group by all order by role desc, count desc""")
        table = RawBlock(
            {"type": "table", "title": "Where cases start and end",
             "columns": [{"key": "activity", "label": "Activity"}, {"key": "role", "label": "Role"}, {"key": "count", "label": "Cases", "format": "integer"}]},
            se.columns, se.column_types, se.rows, total=len(se.rows))
        digest = [f"{_f(cases, 0)} {_noun(t)} cases, {_f(events, 0)} events, {_f(variants, 0)} distinct paths{note}. "
                  f"{_f(dev)}% of cases are off the single most common path (deviation = 1 - top-path cases / cases). "
                  f"{_f(rew)}% have rework (an activity repeated). {_f(mean)} events per case on average.",
                  "Start/end: " + "; ".join(f"{a} ({ro}) {c}" for a, ro, c in se.rows[:8])]
        return self._out("overview", engine, [stat, table], digest)

    # ------------------------------------------------------------------ variants
    async def _variants(self, t: str, p: AnalysisParams) -> AnalysisOutput:
        rows, total_variants = await self._variant_rows(t, p.top_k)
        n = (await self._q(f"with {_ce(t)} select count(distinct case_id) from ce")).rows[0][0]
        engine = "pm4py" if (self.pm and await self._pm(t, "get_variants", {"top_k": 1})) else "sql"
        data = []
        for i, (trace, c) in enumerate(rows, 1):
            label = f"#{i}: {trace[0]} → … → {trace[-1]} ({len(trace)} steps)" if len(trace) > 4 else f"#{i}: " + " → ".join(trace)
            data.append([label, c, round(100 * c / n, 1)])
        if not data:
            blk = RawBlock({"type": "hbar", "title": "Most common paths", "xKey": "variant", "series": [{"key": "count", "label": "Cases"}]}, ["variant", "count", "pct"], ["VARCHAR", "BIGINT", "DOUBLE"], [], empty_reason="No cases.")
            return self._out("variants", engine, [blk], ["No cases."])
        hbar = RawBlock(
            {"type": "hbar", "title": f"Most common paths ({_noun(t)}s)",
             "caption": f"{total_variants:,} distinct paths in {n:,} {_noun(t)}s. Share of cases in tooltip.",
             "xKey": "variant", "series": [{"key": "count", "label": "Cases", "format": "integer"}]},
            ["variant", "count", "pct"], ["VARCHAR", "BIGINT", "DOUBLE"], data, total=total_variants)
        top = rows[0][1]
        stacked = RawBlock(
            {"type": "stacked-bar", "stack": "percent", "title": "On the standard path vs deviating",
             "caption": f"Standard path = the single most common path. Per {_noun(t)}.",
             "xKey": "name", "series": [{"key": "on_path", "label": "On the standard path", "format": "integer"},
                                        {"key": "deviating", "label": "Deviating", "format": "integer"}]},
            ["name", "on_path", "deviating"], ["VARCHAR", "BIGINT", "BIGINT"], [[f"{_noun(t).capitalize()}s", top, n - top]], total=1)
        top_lines = "; ".join(f"#{i} {' > '.join(tr)} ({c:,})" for i, (tr, c) in enumerate(rows[:3], 1))
        digest = [f"{total_variants:,} distinct paths across {n:,} {_noun(t)}s. Top paths: {top_lines}.",
                  f"On the standard path: {top:,} ({100*top/n:.1f}%). Deviating: {n-top:,} ({100*(n-top)/n:.1f}%) — unit is {_noun(t)}, not order."]
        return self._out("variants", engine, [hbar, stacked], digest)

    # ------------------------------------------------------------------ activity frequency
    async def _activity_frequency(self, t: str, p: AnalysisParams) -> AnalysisOutput:
        r = await self._q(f"""with {_ce(t)} select activity, count(*) as count, count(distinct case_id) as cases
                              from ce group by 1 order by count desc, activity""")
        rows = r.rows[: max(p.top_k, 1) if p.top_k != 8 else 20]
        blk = RawBlock({"type": "hbar", "title": "How often each step happens",
                        "caption": f"Events per activity; cases that include it in the tooltip. Per {_noun(t)}.",
                        "xKey": "activity", "series": [{"key": "count", "label": "Events", "format": "integer"}]},
                       r.columns, r.column_types, rows, total=len(r.rows))
        digest = ["Events per activity: " + "; ".join(f"{a} {c:,} (in {k:,} cases)" for a, c, k in r.rows[:10])]
        return self._out("activity_frequency", "sql", [blk], digest)

    # ------------------------------------------------------------------ throughput
    async def _throughput(self, t: str, p: AnalysisParams) -> AnalysisOutput:
        fmt = "%Y-%m" if p.period == "month" else "%Y-%m-%d"
        r = await self._q(f"""with {_ce(t)}, c as (select case_id, min(ts) s from ce group by 1)
                              select strftime(date_trunc('{p.period}', s), '{fmt}') as period, count(*) as cases
                              from c group by 1 order by 1""")
        blk = RawBlock({"type": "area", "title": f"{_noun(t).capitalize()}s started per {p.period}",
                        "caption": f"Cases by the time of their first event; bucketed by {p.period}.",
                        "xKey": "period", "series": [{"key": "cases", "label": "Cases started", "format": "integer"}]},
                       r.columns, r.column_types, r.rows, total=len(r.rows), ordered=True,
                       empty_reason="No dated cases.")
        peak = max(r.rows, key=lambda x: x[1]) if r.rows else None
        digest = [f"{len(r.rows)} {p.period}s of data; "
                  + (f"peak {peak[0]} with {peak[1]:,} cases started; first {r.rows[0][0]} ({r.rows[0][1]:,}), last {r.rows[-1][0]} ({r.rows[-1][1]:,})." if peak else "no data.")]
        return self._out("throughput", "sql", [blk], digest)

    # ------------------------------------------------------------------ durations
    async def _durations(self, t: str, p: AnalysisParams) -> AnalysisOutput:
        d = await self._q(f"""with {_ce(t)}, d as (select case_id, epoch(max(ts) - min(ts)) / 86400.0 as days from ce group by 1)
                              select count(*), quantile_cont(days, 0.5), quantile_cont(days, 0.75), quantile_cont(days, 0.9),
                                     quantile_cont(days, 0.95), quantile_cont(days, 0.99), avg(days), max(days) from d""")
        n, p50, p75, p90, p95, p99, mean, mx = d.rows[0]
        engine: Literal["sql", "pm4py", "mixed"] = "sql"
        pm = await self._pm(t, "get_case_durations", {})
        if pm and "percentiles" in pm:
            engine = "mixed"
            pc = pm["percentiles"]
            p50, p75, p90, p95, p99 = (pc[k] / 86400 for k in ("p50", "p75", "p90", "p95", "p99"))
            mean = pm["mean"] / 86400
        quant = RawBlock({"type": "line", "title": "How long cases take (days)", "caption": f"Elapsed days from a case's first to last event, per {_noun(t)}. n = {n:,}.",
                          "xKey": "q", "series": [{"key": "days", "label": "Days", "format": "days1"}]},
                         ["q", "days"], ["VARCHAR", "DOUBLE"],
                         [["p50", round(p50, 2)], ["p75", round(p75, 2)], ["p90", round(p90, 2)], ["p95", round(p95, 2)], ["p99", round(p99, 2)]],
                         total=5, ordered=True, empty_reason="No cases.") if n else RawBlock({"type": "line", "title": "How long cases take (days)", "xKey": "q", "series": [{"key": "days", "label": "Days"}]}, ["q", "days"], ["VARCHAR", "DOUBLE"], [], empty_reason="No cases.")
        step = max(round(p99 / 10, 1), 0.1) if p99 < 10 else math.ceil(p99 / 10)
        h = await self._q(f"""with {_ce(t)}, d as (select epoch(max(ts) - min(ts)) / 86400.0 as days from ce group by case_id)
                              select least(floor(days / {step}), 10)::int as b, count(*) as cases from d group by 1 order by 1""")
        by_b = {int(b): int(c) for b, c in h.rows}
        hist_rows = [[(f"{i*step:g}–{(i+1)*step:g} d" if i < 10 else f"{10*step:g} d +"), by_b.get(i, 0)] for i in range(11)]
        hist = RawBlock({"type": "histogram", "title": "Spread of case durations",
                         "caption": f"Cases by elapsed days; buckets of {step:g} days, last bucket is everything longer.",
                         "xKey": "bucket", "series": [{"key": "cases", "label": "Cases", "format": "integer"}]},
                        ["bucket", "cases"], ["VARCHAR", "BIGINT"], hist_rows if n else [], total=11, ordered=True)
        digest = [f"Case duration over {n:,} {_noun(t)}s: median {p50:.1f} d, p75 {p75:.1f}, p90 {p90:.1f}, p95 {p95:.1f}, p99 {p99:.1f}; mean {mean:.1f}, longest {mx:.1f} days."
                  " Cases with bogus timestamps are excluded." if n else "No cases."]
        return self._out("durations", engine, [quant, hist], digest)

    # ------------------------------------------------------------------ bottlenecks
    async def _bottlenecks(self, t: str, p: AnalysisParams) -> AnalysisOutput:
        r = await self._q(f"""
            with {_ce(t)}, s as (select case_id, activity, ts, lag(activity) over w as prev_act, lag(ts) over w as prev_ts
                                 from ce window w as (partition by case_id order by seq))
            select prev_act || ' → ' || activity as transition,
                   round(avg(epoch(ts - prev_ts)) / 86400, 2) as days, count(*) as n
            from s where prev_act is not null group by all having count(*) >= {p.min_support}
            order by days desc, transition limit 200""")
        rows = r.rows[: p.top_k]
        blk = RawBlock({"type": "hbar", "title": f"Longest waits between steps ({_noun(t)})",
                        "caption": f"Mean wait between consecutive steps, per {_noun(t)}. n = transitions observed; edges with n < {p.min_support} hidden.",
                        "xKey": "transition", "series": [{"key": "days", "label": "Mean wait (days)", "format": "days1"}]},
                       r.columns, r.column_types, rows, total=len(r.rows), ordered=True,
                       empty_reason=f"No transitions with n ≥ {p.min_support}.")
        digest = ([f"Mean wait between consecutive steps per {_noun(t)} (edges with n >= {p.min_support}): "
                   + "; ".join(f"{tr} {d} d (n={n:,})" for tr, d, n in rows)
                   + f". {len(r.rows)} qualifying transitions in total."] if rows else [f"No transitions with n >= {p.min_support}."])
        pm = await self._pm_temporal(t)
        return self._out("bottlenecks", "mixed" if pm else "sql", [blk], digest + pm)

    async def _common_activities(self, t: str, share: float = 0.05) -> set[str]:
        """Activities present in at least `share` of cases: pm4py's temporal profile gives no support counts, so rare pairs are noise."""
        r = await self._q(f"""with {_ce(t)}, n as (select count(distinct case_id) c from ce)
                              select activity from ce group by activity
                              having count(distinct case_id) >= {share} * (select c from n)""")
        return {row[0] for row in r.rows}

    _TP = re.compile(r"^(.+?) -> (.+?) :\s+AVG:\s*([0-9.]+) s\s+STD:\s*([0-9.]+) s", re.M)

    async def _pm_temporal(self, t: str) -> list[str]:
        """pm4py's temporal profile: mean and spread of the time between ANY two steps of a case (not only consecutive ones)."""
        text = await self._pm_text(t, "discover_temporal_profile", {})
        if not text:
            return []
        common = await self._common_activities(t)
        pairs = [(a.strip(), b.strip(), float(avg), float(sd)) for a, b, avg, sd in self._TP.findall(readable(text))
                 if float(sd) > 0 and a.strip() in common and b.strip() in common]
        if not pairs:
            return []
        longest = sorted(pairs, key=lambda x: -x[2])[:5]
        out = ["pm4py temporal profile (time between any two steps of a case, not only consecutive ones; mean ± spread; steps in at "
               "least 5% of cases): "
               + "; ".join(f"{a} → {b} {dur(m)} ± {dur(s)}" for a, b, m, s in longest) + "."]
        shaky = sorted([x for x in pairs if x[2] >= 3600 and x[3] / x[2] >= 1], key=lambda x: -x[3] / x[2])[:3]
        if shaky:
            out.append("Most unpredictable waits (spread larger than the mean: the step is sometimes quick, sometimes stuck, which "
                       "points at manual queues or chasing): " + "; ".join(f"{a} → {b} mean {dur(m)}, spread {dur(s)}" for a, b, m, s in shaky) + ".")
        return out

    # ------------------------------------------------------------------ rework
    async def _rework(self, t: str, p: AnalysisParams) -> AnalysisOutput:
        s = await self._q(f"""with {_ce(t)}, c as (select case_id, activity, count(*) k from ce group by 1, 2),
                              per_case as (select case_id, max(k) > 1 as re from c group by 1)
                              select count(*) filter (where re) as cases_with_rework, count(*) as cases,
                                     round(100.0 * count(*) filter (where re) / count(*), 1) as rework_pct from per_case""")
        r = await self._q(f"""with {_ce(t)}, c as (select case_id, activity, count(*) as k from ce group by 1, 2)
                              select activity, sum(k - 1)::bigint as extra, count(*) filter (where k > 1) as cases
                              from c group by 1 having sum(k - 1) > 0 order by extra desc, activity limit 100""")
        with_rw, n, pct = s.rows[0]
        stat = RawBlock({"type": "stat", "title": "Cases with rework", "caption": f"Share of {_noun(t)}s where any activity happened more than once.",
                         "tiles": [{"valueKey": "rework_pct", "label": "Cases with rework", "format": "percent1"},
                                   {"valueKey": "cases_with_rework", "label": "Cases affected", "format": "integer", "line": "count"},
                                   {"valueKey": "cases", "label": "All cases", "format": "integer", "line": "count"}]},
                        s.columns, s.column_types, s.rows, total=1)
        rows = r.rows[: p.top_k]
        bar = RawBlock({"type": "grouped-bar", "title": "Repeated steps", "caption": f"Extra occurrences vs cases affected, per {_noun(t)}.",
                        "xKey": "activity", "series": [{"key": "extra", "label": "Extra occurrences", "format": "integer"},
                                                       {"key": "cases", "label": "Cases affected", "format": "integer"}]},
                       r.columns, r.column_types, rows, total=len(r.rows), ordered=True, empty_reason="No activity repeats within a case.")
        digest = [f"{pct}% of {n:,} {_noun(t)}s ({with_rw:,}) have at least one repeated activity.",
                  (("Repeats: " + "; ".join(f"{a} +{e:,} extra in {c:,} cases" for a, e, c in rows)) if rows
                   else "No activity repeats within a case.")
                  + " Repeats can be legitimate (e.g. split shipments) or waste; judge from the business meaning."]
        blocks = [stat, bar]
        overlay = await self._repeat_money(t, [a for a, _, _ in rows])
        if overlay:
            blocks.append(overlay[0])
            digest += overlay[1]
        pm = await self._pm_self_loops(t)
        return self._out("rework", "mixed" if pm else "sql", blocks, digest + pm)

    _DFG = re.compile(r"^(.+?) -> (.+?) \( frequency = (\d+)\s+performance = ([0-9.]+) \)", re.M)

    async def _pm_self_loops(self, t: str) -> list[str]:
        """pm4py's directly-follows graph: steps immediately followed by themselves (redo right away) and how long that takes."""
        text = await self._pm_text(t, "abstract_dfg", {"include_performance": True, "max_len": 20000})
        if not text:
            return []
        loops = [(a.strip(), int(n), float(p)) for a, b, n, p in self._DFG.findall(readable(text)) if a.strip() == b.strip()]
        if not loops:
            return ["pm4py directly-follows graph: no step is immediately repeated."]
        loops.sort(key=lambda x: -x[1])
        return ["pm4py immediate repeats (a step directly followed by the same step; mean time before the repeat): "
                + "; ".join(f"{a} {n:,} times, {dur(p)}" for a, n, p in loops[:6])
                + ". Immediate repeats are redo work or batch entry: automate or validate the step at the first attempt."]

    async def _repeat_money(self, t: str, activities: list[str]) -> tuple[RawBlock, list[str]] | None:
        """For repeated steps: how many *distinct* money-carrying objects sit behind the repeated events.

        A repeated event is not a repeated object (a payment executed three times is still one payment); amounts are
        summed over distinct objects, never events x amount. Money objects that are themselves case notions are skipped:
        they are already counted per case, so there is no event-vs-object ambiguity.
        """
        money = [m for m in self.cfg.money if m.object_type not in self.cfg.case_types.build]
        if not money or not activities:
            return None
        acts = ", ".join("'" + a.replace("'", "''") + "'" for a in activities)
        rows: list[list[Any]] = []
        cols = ["activity", "money_object", "cases_repeating", "extra_events", "cases_with_several_objects", "distinct_objects", "amount_distinct"]
        types = ["VARCHAR", "VARCHAR", "BIGINT", "BIGINT", "BIGINT", "BIGINT", "DOUBLE"]
        grains: dict[str, str] = {}
        for m in money:
            r = await self._q(f"""with {_ce(t)}, rep as (select case_id, activity, count(*) k from ce where activity in ({acts})
                                                    group by 1, 2 having count(*) > 1),
                  lk as (select r.case_id, r.activity, r.k, eo.object_id from rep r
                         join ce on ce.case_id = r.case_id and ce.activity = r.activity
                         join event_objects eo on eo.event_id = ce.event_id and eo.object_type = '{m.object_type}'),
                  per as (select case_id, activity, any_value(k) k, count(distinct object_id) n_obj from lk group by 1, 2),
                  agg as (select activity, count(*) cases_repeating, sum(k - 1)::bigint extra_events,
                                 count(*) filter (where n_obj > 1) cases_with_several_objects from per group by 1),
                  dist as (select d.activity, count(*) distinct_objects, coalesce(sum(c.{m.attribute}), 0) amount_distinct
                           from (select distinct activity, object_id from lk) d
                           left join {m.object_type}_current c on c.object_id = d.object_id group by 1)
                  select agg.activity, '{m.object_type}', cases_repeating, extra_events, cases_with_several_objects,
                         distinct_objects, amount_distinct
                  from agg join dist using (activity) order by extra_events desc, agg.activity""")
            if r.rows:
                rows += [list(x) for x in r.rows]
                grains[m.object_type] = f"{m.object_type}.{m.attribute} ({m.grain})"
        if not rows:
            return None
        block = RawBlock({"type": "table", "title": "Repeats vs distinct money objects",
                          "caption": "A repeated event is not necessarily a second payment: compare the objects behind the repeats. Amounts are summed over distinct objects.",
                          "columns": [{"key": "activity", "label": "Repeated step"}, {"key": "money_object", "label": "Money object"},
                                      {"key": "cases_repeating", "label": f"{_noun(t).capitalize()}s repeating", "format": "integer"},
                                      {"key": "extra_events", "label": "Extra events", "format": "integer"},
                                      {"key": "cases_with_several_objects", "label": "With >1 object", "format": "integer"},
                                      {"key": "distinct_objects", "label": "Distinct objects", "format": "integer"},
                                      {"key": "amount_distinct", "label": "Amount (distinct objects)", "format": "integer"}]},
                         cols, types, rows, total=len(rows))
        digest = []
        for a, mo, cases, extra, multi, dist, amt in rows:
            verdict = (f"{multi:,} of them have more than one {mo}, so a genuine duplicate is possible there" if multi
                       else f"none has a second {mo} (each has exactly one): these are repeated events on the same {mo}, not a second {mo} "
                            "(retries, re-posting or logging twice). Do not call it a duplicate payment unless the bank confirms")
            digest.append(f"{a}: {cases:,} {_noun(t)}s repeat it (+{extra:,} extra events) across {dist:,} distinct {mo} objects; {verdict}. "
                          f"{grains[mo].split(' (')[0]} summed over those {dist:,} distinct {mo} objects = {amt:,.0f} (money involved, not money lost; never events x amount).")
        return block, digest

    # ------------------------------------------------------------------ resources
    async def _resources(self, t: str, p: AnalysisParams) -> AnalysisOutput:
        cov = await self._q(f"""with {_ce(t)} select count(*) as events, count(resource) as with_resource,
                                round(100.0 * count(resource) / count(*), 1) as coverage_pct from ce""")
        ev, with_r, pct = cov.rows[0]
        kind = self.cfg.resource.kind if self.cfg.resource else None
        what = "people" if self.cfg.id.startswith("om") else ("equipment" if kind == "object" else "teams or users")
        stat = RawBlock({"type": "stat", "title": "How much of the log names who did the work",
                         "caption": f"Events with a resource attached. For this log the resource is {what}.",
                         "tiles": [{"valueKey": "coverage_pct", "label": "Steps with a resource", "format": "percent1"},
                                   {"valueKey": "with_resource", "label": "Events with a resource", "format": "integer", "line": "count"}]},
                        cov.columns, cov.column_types, cov.rows, total=1)
        if not with_r:
            return self._out("resources", "sql", [stat], [f"No resource information in this log ({ev:,} events, 0% attributed). Say so; do not guess."])
        load = await self._q(f"""with {_ce(t)} select resource, count(*) as events, count(distinct case_id) as cases from ce
                                 where resource is not null group by 1 order by events desc, resource limit 200""")
        rows = load.rows[: p.top_k]
        hbar = RawBlock({"type": "hbar", "title": f"Who carries the load ({what})", "caption": f"Events handled per resource; {pct}% of events have a resource.",
                         "xKey": "resource", "series": [{"key": "events", "label": "Events", "format": "integer"}]},
                        load.columns, load.column_types, rows, total=len(load.rows), ordered=True)
        blocks = [stat, hbar]
        role = await self._q(f"""with {_ce(t)} select coalesce(e.resource_role, '(no role)') as role, count(*) as events
                                 from ce join events e using (event_id) where ce.resource is not null group by 1 order by events desc""")
        if len(role.rows) > 1 or (role.rows and role.rows[0][0] != "(no role)"):
            blocks.append(RawBlock({"type": "bar", "title": "Workload by role", "caption": "Events handled per role.",
                                    "xKey": "role", "series": [{"key": "events", "label": "Events", "format": "integer"}]},
                                   role.columns, role.column_types, role.rows, total=len(role.rows), ordered=True))
        ho = await self._q(f"""with {_ce(t)}, s as (select resource, lag(resource) over (partition by case_id order by seq) as prev from ce)
                               select prev as "from", resource as "to", count(*) as count from s
                               where prev is not null and resource is not null and prev <> resource
                               group by all order by count desc, 1, 2 limit 10""")
        if ho.rows:
            blocks.append(RawBlock({"type": "table", "title": "Busiest handovers",
                                    "caption": "How often work passes from one resource to the next within a case.",
                                    "columns": [{"key": "from", "label": "From"}, {"key": "to", "label": "To"}, {"key": "count", "label": "Handovers", "format": "integer"}]},
                                   ho.columns, ho.column_types, ho.rows, total=len(ho.rows)))
        top_share = 100 * rows[0][1] / with_r if rows else 0
        digest = [f"Resource coverage: {pct}% of {ev:,} events name a resource ({what}); the rest are unattributed.",
                  "Load: " + "; ".join(f"{r_} {e:,}" for r_, e, _ in rows) + f". Busiest = {top_share:.0f}% of attributed events.",
                  ("Roles: " + "; ".join(f"{a} {b:,}" for a, b in role.rows[:6])) if len(blocks) > 2 and len(role.rows) else "",
                  ("Top handovers: " + "; ".join(f"{a} → {b} {c:,}" for a, b, c in ho.rows[:5])) if ho.rows else ""]
        pm = await self._pm_resources(t)
        digest += pm
        return self._out("resources", "mixed" if pm else "sql", blocks, [d for d in digest if d])

    _SNA = re.compile(r"^\s*(.+?) -> (.+?)\s+\(weight=([0-9.]+)\)", re.M)

    async def _pm_resources(self, t: str) -> list[str]:
        """pm4py's handover network and organisational roles, placeholders ("(unassigned)") left out."""
        out: list[str] = []
        net = await self._pm_text(t, "discover_handover_network", {})
        if net:
            edges = [(a.strip(), b.strip(), float(w)) for a, b, w in self._SNA.findall(tidy(net)) if a.strip() != b.strip()]
            if edges:
                out.append("pm4py handover network (share of all handovers in the log, from → to; work staying with the same resource and "
                           "events with no resource left out): " + "; ".join(f"{a} → {b} {100 * w:.1f}%" for a, b, w in edges[:8])
                           + ". Frequent handovers between people are manual hand-offs: candidates to automate.")
        got = await self._pm_run(t, "discover_organizational_roles", {})
        roles = ((got[0].structured or {}).get("roles_preview") or []) if got else []
        lines = []
        for r in sorted(roles, key=lambda x: -int(x.get("size") or 0)):
            people = [p for p in r.get("resources") or [] if p != UNASSIGNED]
            if not people:
                continue
            acts = ", ".join(r.get("activities") or [])
            who = people[0] if len(people) == 1 else f"{len(people)} resources (e.g. {', '.join(people[:3])})"
            lines.append(f"{acts} ({int(r.get('size') or 0):,} events) by {who}")
        if lines:
            out.append("pm4py organisational roles (groups of activities done by the same resources): " + "; ".join(lines[:6])
                       + ". A role that repeats one or two activities at high volume is a strong automation candidate.")
        return out
