"""get_schema: compact markdown from the cached taxonomy (no MCP round trip)."""
from __future__ import annotations

from typing import Literal

from observe.taxonomy import sanitize
from observe.tools.base import ToolContext, ToolResult

Section = Literal["overview", "tables", "activities", "object_types", "attributes"]


async def get_schema(ctx: ToolContext, section: Section = "overview") -> ToolResult:
    tax, cfg = ctx.rt.tax, ctx.rt.cfg
    raw = tax.raw
    ts = raw["time_span"]
    n_obj = sum(o["count"] for o in raw["object_types"])
    summary = (f"{len(raw['object_types'])} object types · {len(raw['activities'])} activities · "
               f"{raw['n_events']:,} events · {(ts['from'] or '')[:7]}–{(ts['to'] or '')[:7]}")
    lines: list[str] = []
    if section == "overview":
        lines += [f"# {sanitize(cfg.title)}", f"{raw['n_events']:,} events, {n_obj:,} objects, {ts['from'][:10]} to {ts['to'][:10]} ({ts['days']} days).",
                  f"Case notions (use as `object_type` in run_analysis / `case_events_<type>` tables): default **{raw['case_types']['default']}** "
                  f"({cfg.unit_label}); available: {', '.join(raw['case_types']['build'])}.",
                  "Families: " + ", ".join(f"{k}→{v}" for k, v in raw["case_types"]["families"].items()) + "." if raw["case_types"]["families"] else ""]
        res = raw["resource"]
        lines.append(f"Resources: kind={res['kind']}, {res['coverage_pct']}% of events have a resource attached"
                     + (" (people or equipment, see `events.resource`, `events.resource_role`)." if res['kind'] else " (no resource data)."))
        for m in raw["money"]:
            lines.append(f"Money: `{m['object_type']}_current.{m['attribute']}` ({m['grain']}). Sum it over distinct objects only; "
                         "never join it to case_events / event_objects before aggregating (that multiplies it).")
        for dq in raw["data_quality"]:
            lines.append(f"Data quality: {sanitize(dq['note'])}")
        lines.append("Next: call get_schema with section tables / activities / object_types for details.")
    if section in ("overview", "activities"):
        lines.append("## Activities (case-sensitive exact names)")
        lines += [f"- `{sanitize(a['name'])}` ({a['count']:,} events)" for a in raw["activities"][:60]]
        if len(raw["activities"]) > 60:
            lines.append(f"- … {len(raw['activities']) - 60} more")
    if section in ("overview", "object_types"):
        lines.append("## Object types")
        for o in raw["object_types"]:
            attrs = ", ".join(f"{a['name']} ({a['type']})" for a in o["attributes"]) or "no attributes"
            lines.append(f"- `{o['name']}` ({o['count']:,}); table `{o['name']}_current`: {attrs}")
        q = raw["qualifiers"]
        lines.append(f"Event→object qualifiers: {', '.join(sanitize(x) for x in q['e2o'][:30])}")
        lines.append(f"Object→object qualifiers: {', '.join(sanitize(x) for x in q['o2o'][:30])}")
    if section in ("overview", "tables"):
        lines.append("## Tables (query these; DuckDB SQL)")
        for t in raw["tables"]:
            cols = ", ".join(f"{c} {ty}" for c, ty in t["columns"])
            lines.append(f"- `{t['name']}` — {t['grain']}: {cols}")
        lines.append("Case tables: `case_events_<type>` has one row per (case, event) with `seq` = order within the case; "
                     "`ts_suspect`/`case_suspect` mark bogus timestamps (exclude with `where not case_suspect`).")
    if section == "attributes":
        lines.append("## Attributes")
        for o in raw["object_types"]:
            for a in o["attributes"]:
                s = ", ".join(sanitize(x) for x in a["samples"])
                lines.append(f"- `{o['name']}_current.{a['name']}` {a['type']}; e.g. {s}")
        if raw["event_attributes"]:
            lines.append("Event attributes (table `event_attributes`, long form): " + ", ".join(sanitize(x) for x in raw["event_attributes"][:40]))
    content = "\n".join(x for x in lines if x)
    return ToolResult(content, {"kind": "schema", "datasetId": ctx.dataset_id, "summary": summary})
