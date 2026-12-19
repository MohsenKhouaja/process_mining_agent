"""Build step: raw OCEL 2.0 (SQLite or JSON) -> `ocel.duckdb` + sorted flat Parquet logs + taxonomy.json.

Uses DuckDB only (no pm4py). The canonical schema is identical across datasets; the model only
ever queries the prepared file, never the raw OCEL tables.

Canonical tables
  events(event_id, activity, ts, resource, resource_role, ts_suspect)
  event_objects(event_id, object_id, object_type, qualifier)
  event_attributes(event_id, attribute, value_text, value_num)
  objects(object_id, object_type)
  object_attributes(object_id, object_type, attribute, value_num, value_text, valid_from)
  <type>_current(object_id, <attr>...)          one row per object, latest non-empty value per attribute
  o2o(source_id, target_id, qualifier)
  case_events_<case_type>(case_id, event_id, activity, ts, resource, ts_suspect, case_suspect, seq)
"""
from __future__ import annotations

import csv
import json
import re
import sqlite3
import tempfile
from pathlib import Path
from typing import Any

import duckdb

from observe.config import DatasetConfig, get_dataset

EPOCH = "1970-01-01 00:00:00"
_SKIP_OBJ_COLS = {"ocel_id", "ocel_time", "ocel_changed_field", "new_value"}
_SKIP_EVT_COLS = {"ocel_id", "ocel_time", "ocel:activity"}


def snake(name: str) -> str:
    s = re.sub(r"(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z0-9])(?=[A-Z])", "_", name.strip())
    s = re.sub(r"[^0-9a-zA-Z]+", "_", s).strip("_").lower()
    return s or "x"


def attr_name(name: str, strip_sap: bool) -> str:
    if strip_sap:
        m = re.match(r"^(.*[a-z])([A-Z]{5,})$", name)
        if m:
            name = m.group(1)
    return snake(name)


def _q(ident: str) -> str:
    return '"' + ident.replace('"', '""') + '"'


def _lit(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


# --------------------------------------------------------------------------- staging

STAGING_DDL = """
create table stg_events(event_id varchar, activity varchar, ts_text varchar);
create table stg_event_attrs(event_id varchar, attribute varchar, value_text varchar);
create table stg_event_objects(event_id varchar, object_id varchar, qualifier varchar);
create table stg_objects(object_id varchar, object_type varchar);
create table stg_obj_attrs(object_id varchar, attribute varchar, value_text varchar, valid_from_text varchar);
create table stg_o2o(source_id varchar, target_id varchar, qualifier varchar);
"""


def _load_sqlite(con: duckdb.DuckDBPyConnection, path: Path, cfg: DatasetConfig) -> None:
    lite = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        con.execute("install sqlite; load sqlite;")
        con.execute(f"attach {_lit(str(path))} as src (type sqlite, read_only)")

        def cols(table: str) -> list[str]:
            return [r[1] for r in lite.execute(f"pragma table_info({_q(table)})")]

        for act, suffix in lite.execute("select ocel_type, ocel_type_map from event_map_type").fetchall():
            t = f"event_{suffix}"
            con.execute(
                f"insert into stg_events select ocel_id, {_lit(act)}, cast(ocel_time as varchar) from src.{_q(t)}"
            )
            for c in cols(t):
                if c in _SKIP_EVT_COLS:
                    continue
                con.execute(
                    f"insert into stg_event_attrs select ocel_id, {_lit(c)}, cast({_q(c)} as varchar) "
                    f"from src.{_q(t)} where {_q(c)} is not null"
                )
        con.execute(
            "insert into stg_event_objects select ocel_event_id, ocel_object_id, coalesce(ocel_qualifier,'') "
            "from src.event_object"
        )
        for otype, suffix in lite.execute("select ocel_type, ocel_type_map from object_map_type").fetchall():
            t = f"object_{suffix}"
            con.execute(
                f"insert into stg_objects select ocel_id, {_lit(snake(otype))} from src.object where ocel_type = {_lit(otype)}"
            )
            tcols = cols(t)
            has_cf = "ocel_changed_field" in tcols
            has_time = "ocel_time" in tcols
            for c in tcols:
                if c in _SKIP_OBJ_COLS:
                    continue
                cond = (
                    f"(ocel_changed_field is null or ocel_changed_field = {_lit(c)})" if has_cf else "true"
                )
                vf = "cast(ocel_time as varchar)" if has_time else "null"
                con.execute(
                    f"insert into stg_obj_attrs select ocel_id, {_lit(c)}, cast({_q(c)} as varchar), {vf} "
                    f"from src.{_q(t)} where {_q(c)} is not null and trim(cast({_q(c)} as varchar)) <> '' and {cond}"
                )
        con.execute(
            "insert into stg_o2o select ocel_source_id, ocel_target_id, coalesce(ocel_qualifier,'') from src.object_object"
        )
        con.execute("detach src")
    finally:
        lite.close()


def _copy_rows(con: duckdb.DuckDBPyConnection, table: str, rows: list[tuple]) -> None:
    if not rows:
        return
    with tempfile.NamedTemporaryFile("w", suffix=".csv", newline="", delete=False) as f:
        w = csv.writer(f)
        w.writerows(rows)
        name = f.name
    try:
        con.execute(f"copy {table} from {_lit(name)} (format csv, header false, null '')")
    finally:
        Path(name).unlink(missing_ok=True)


def _fmt(v: Any) -> str | None:
    if v is None:
        return None
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, float) and v.is_integer():
        return str(int(v)) if abs(v) < 1e15 else repr(v)
    return str(v)


def _load_json(con: duckdb.DuckDBPyConnection, path: Path, cfg: DatasetConfig) -> None:
    doc = json.loads(path.read_text())
    ev, ea, eo, ob, oa, o2o = [], [], [], [], [], []
    for e in doc["events"]:
        eid = str(e["id"])
        ev.append((eid, e["type"], e["time"]))
        for a in e.get("attributes") or []:
            v = _fmt(a.get("value"))
            if v not in (None, ""):
                ea.append((eid, a["name"], v))
        for r in e.get("relationships") or []:
            eo.append((eid, str(r["objectId"]), r.get("qualifier") or ""))
    for o in doc["objects"]:
        oid = str(o["id"])
        ob.append((oid, snake(o["type"])))
        for a in o.get("attributes") or []:
            v = _fmt(a.get("value"))
            if v not in (None, ""):
                oa.append((oid, a["name"], v, a.get("time")))
        for r in o.get("relationships") or []:
            o2o.append((oid, str(r["objectId"]), r.get("qualifier") or ""))
    for table, rows in [
        ("stg_events", ev), ("stg_event_attrs", ea), ("stg_event_objects", eo),
        ("stg_objects", ob), ("stg_obj_attrs", oa), ("stg_o2o", o2o),
    ]:
        _copy_rows(con, table, rows)


# --------------------------------------------------------------------------- enrichment


def _enrich(con: duckdb.DuckDBPyConnection, cfg: DatasetConfig) -> None:
    """Repair bare OCEL objects from their events (config `enrich`): rename types, add links and attributes."""
    en = cfg.enrich
    for old, new in en.rename_object_types.items():
        con.execute("update stg_objects set object_type = ? where object_type = ?", [new, old])
    nulls = ", ".join(_lit(v) for v in ["", *en.null_values])
    for t, cols in en.attributes_from_events.items():
        for attr, col in cols.items():
            con.execute(
                f"""insert into stg_obj_attrs
                    select eo.object_id, {_lit(col)}, ea.value_text, ev.ts_text
                    from stg_event_objects eo
                    join stg_objects o on o.object_id = eo.object_id and o.object_type = {_lit(t)}
                    join stg_event_attrs ea on ea.event_id = eo.event_id and ea.attribute = {_lit(attr)}
                    join stg_events ev on ev.event_id = eo.event_id
                    where ea.value_text not in ({nulls})"""
            )
    for rule in en.links:
        def keyed(t: str) -> str:
            return f"""select distinct eo.object_id, ea.value_text as k from stg_event_objects eo
                       join stg_objects o on o.object_id = eo.object_id and o.object_type = {_lit(t)}
                       join stg_event_attrs ea on ea.event_id = eo.event_id and ea.attribute = {_lit(rule.attribute)}
                       where ea.value_text not in ({nulls})"""
        con.execute(
            f"""insert into stg_o2o select distinct s.object_id, t.object_id, {_lit(rule.qualifier)}
                from ({keyed(rule.source)}) s join ({keyed(rule.target)}) t on s.k = t.k"""
        )


# --------------------------------------------------------------------------- derivation


def _ts(expr: str) -> str:
    return f"try_cast(replace(replace({expr}, 'Z', ''), 'T', ' ') as timestamp)"


def _derive(con: duckdb.DuckDBPyConnection, cfg: DatasetConfig) -> dict[str, Any]:
    con.execute(
        f"""
        create table event_attributes as
        select event_id, attribute, value_text, try_cast(value_text as double) as value_num
        from stg_event_attrs;
        create table event_objects as
        select distinct eo.event_id, eo.object_id, o.object_type, eo.qualifier
        from stg_event_objects eo join stg_objects o on o.object_id = eo.object_id
        where eo.event_id in (select event_id from stg_events);
        create table objects as select distinct object_id, object_type from stg_objects;
        create table o2o as select distinct source_id, target_id, qualifier from stg_o2o;
        """
    )
    # object attributes (typed) ------------------------------------------------------------
    strip = cfg.strip_sap_suffix
    attrs = con.execute("select distinct attribute from stg_obj_attrs").fetchall()
    con.create_function("canon_attr", lambda n: attr_name(n, strip), [str], str)  # type: ignore[arg-type]
    con.execute(
        f"""
        create table object_attributes as
        select a.object_id, o.object_type, canon_attr(a.attribute) as attribute,
               try_cast(a.value_text as double) as value_num, a.value_text as value_text,
               coalesce({_ts('a.valid_from_text')}, timestamp '{EPOCH}') as valid_from
        from stg_obj_attrs a join objects o using(object_id)
        """
    )
    # <type>_current -----------------------------------------------------------------------
    types = [r[0] for r in con.execute("select distinct object_type from objects order by 1").fetchall()]
    current_cols: dict[str, list[tuple[str, str]]] = {}
    for t in types:
        names = [
            r[0]
            for r in con.execute(
                "select distinct attribute from object_attributes where object_type = ? order by 1", [t]
            ).fetchall()
        ]
        select = ["o.object_id"]
        out_cols = [("object_id", "VARCHAR")]
        for n in names:
            numeric = con.execute(
                "select count(*) filter (where value_num is not null) = count(*) from object_attributes "
                "where object_type = ? and attribute = ?",
                [t, n],
            ).fetchone()[0]
            if numeric:
                expr = f"arg_max(value_num, valid_from) filter (where attribute = {_lit(n)})"
                typ = "DOUBLE"
            else:
                expr = f"arg_max(value_text, valid_from) filter (where attribute = {_lit(n)})"
                typ = "VARCHAR"
            select.append(f"{expr} as {_q(n)}")
            out_cols.append((n, typ))
        con.execute(
            f"""create table {_q(t + '_current')} as
                select {', '.join(select)} from objects o
                left join object_attributes a on a.object_id = o.object_id
                where o.object_type = {_lit(t)} group by o.object_id order by o.object_id"""
        )
        current_cols[t] = out_cols
    # events -------------------------------------------------------------------------------
    con.execute(
        f"create table events_base as select event_id, activity, {_ts('ts_text')} as ts from stg_events"
    )
    res = cfg.resource
    resource_sql = "null::varchar"
    role_sql = "null::varchar"
    if res and res.kind == "event_attribute":
        nulls = ", ".join(_lit(x) for x in res.null_values) or "''"
        con.execute(
            f"""create table ev_resource as select event_id, value_text as resource from event_attributes
                where attribute = {_lit(res.attribute or '')} and value_text not in ({nulls})"""
        )
    elif res and res.kind == "object":
        prio = {q: i for i, q in enumerate(res.qualifier_priority)}
        con.create_function("qprio", lambda q: prio.get(q, 99), [str], int)  # type: ignore[arg-type]
        types_sql = ", ".join(_lit(t) for t in res.object_types)
        con.execute(
            f"""create table ev_resource as
                select event_id, arg_min(object_id, (qprio(qualifier), object_id)) as resource
                from event_objects where object_type in ({types_sql}) group by event_id"""
        )
    else:
        con.execute("create table ev_resource(event_id varchar, resource varchar)")
    resource_sql = "r.resource"
    # role: the `role` attribute of the resource object, when there is one
    role_join = ""
    if res and res.kind == "object" and any(
        "role" in [c for c, _ in current_cols.get(t, [])] for t in res.object_types
    ):
        parts = [t for t in res.object_types if "role" in [c for c, _ in current_cols.get(t, [])]]
        union = " union all ".join(f'select object_id, role from {_q(t + "_current")}' for t in parts)
        role_join = f"left join ({union}) rl on rl.object_id = r.resource"
        role_sql = "rl.role"
    con.execute(
        f"""
        create table events as
        with med as (select epoch(to_timestamp(quantile_cont(epoch(ts), 0.5))) as m from events_base where ts is not null)
        select b.event_id, b.activity, b.ts, {resource_sql} as resource, {role_sql} as resource_role,
               coalesce(b.ts is null or abs(epoch(b.ts) - med.m) > 3 * 365.25 * 86400, false) as ts_suspect
        from events_base b cross join med
        left join ev_resource r using(event_id) {role_join}
        order by b.ts, b.event_id
        """
    )
    # case logs ----------------------------------------------------------------------------
    case_info = {}
    for ct in cfg.case_types.build:
        if ct not in types:
            raise ValueError(f"{cfg.id}: case type {ct!r} is not an object type (have {types})")
        attr = cfg.case_types.from_attribute.get(ct)
        if attr:
            link = (f"select distinct event_id, value_text as object_id from event_attributes "
                    f"where attribute = {_lit(attr)}")
        else:
            link = f"select distinct event_id, object_id from event_objects where object_type = {_lit(ct)}"
        con.execute(
            f"""
            create temp table ce_pass1 as
            select eo.object_id as case_id, e.event_id, e.activity, e.ts, e.resource, e.ts_suspect
            from ({link}) eo join events e using(event_id)
            """
        )
        con.execute(
            """
            create temp table act_rank as
            with p as (
              select activity, row_number() over (partition by case_id order by ts, event_id) as rn,
                     count(*) over (partition by case_id) as n from ce_pass1)
            select activity, dense_rank() over (order by avg(rn::double / n), activity) as activity_rank
            from p group by activity
            """
        )
        tname = _q(f"case_events_{ct}")
        con.execute(
            f"""
            create table {tname} as
            select c.case_id, c.event_id, c.activity, c.ts, c.resource, c.ts_suspect,
                   bool_or(c.ts_suspect) over (partition by c.case_id) as case_suspect,
                   row_number() over (partition by c.case_id order by c.ts, r.activity_rank, c.event_id) as seq
            from ce_pass1 c join act_rank r using(activity)
            order by case_id, seq
            """
        )
        con.execute("drop table ce_pass1; drop table act_rank;")
        case_info[ct] = con.execute(
            f"select count(distinct case_id), count(*), count(distinct case_id) filter (where case_suspect) from {tname}"
        ).fetchone()
    return {"types": types, "current_cols": current_cols, "case_info": case_info}


# --------------------------------------------------------------------------- outputs


def _taxonomy(con: duckdb.DuckDBPyConnection, cfg: DatasetConfig, info: dict[str, Any]) -> dict[str, Any]:
    ev = con.execute("select count(*), min(ts) filter (where not ts_suspect), max(ts) filter (where not ts_suspect), "
                     "count(*) filter (where ts_suspect), count(resource) from events").fetchone()
    n_events, t0, t1, n_suspect, n_res = ev
    object_types = []
    for t in info["types"]:
        n = con.execute("select count(*) from objects where object_type = ?", [t]).fetchone()[0]
        attrs = []
        for col, typ in info["current_cols"][t]:
            if col == "object_id":
                continue
            s = [r[0] for r in con.execute(
                f"select distinct {_q(col)} from {_q(t + '_current')} where {_q(col)} is not null order by 1 limit 3").fetchall()]
            attrs.append({"name": col, "type": typ, "samples": s})
        object_types.append({"name": t, "count": n, "attributes": attrs})
    activities = [
        {"name": a, "count": c}
        for a, c in con.execute("select activity, count(*) from events group by 1 order by 2 desc, 1").fetchall()
    ]
    tables = []
    for t in info["types"]:
        tables.append({
            "name": f"{t}_current", "grain": f"one row per {t} (latest value of each attribute)",
            "columns": [[c, ty] for c, ty in info["current_cols"][t]],
        })
    for ct in cfg.case_types.build:
        n_cases, n_rows, n_susp = info["case_info"][ct]
        tables.append({
            "name": f"case_events_{ct}", "grain": f"one row per ({ct} case, event); {n_cases:,} cases, {n_rows:,} rows",
            "columns": [["case_id", "VARCHAR"], ["event_id", "VARCHAR"], ["activity", "VARCHAR"], ["ts", "TIMESTAMP"],
                        ["resource", "VARCHAR"], ["ts_suspect", "BOOLEAN"], ["case_suspect", "BOOLEAN"], ["seq", "BIGINT"]],
        })
    base = [
        ("events", "one row per event", [["event_id", "VARCHAR"], ["activity", "VARCHAR"], ["ts", "TIMESTAMP"],
                                         ["resource", "VARCHAR"], ["resource_role", "VARCHAR"], ["ts_suspect", "BOOLEAN"]]),
        ("event_objects", "one row per event-to-object link", [["event_id", "VARCHAR"], ["object_id", "VARCHAR"], ["object_type", "VARCHAR"], ["qualifier", "VARCHAR"]]),
        ("event_attributes", "one row per event attribute value", [["event_id", "VARCHAR"], ["attribute", "VARCHAR"], ["value_text", "VARCHAR"], ["value_num", "DOUBLE"]]),
        ("objects", "one row per object", [["object_id", "VARCHAR"], ["object_type", "VARCHAR"]]),
        ("object_attributes", "one row per attribute value version", [["object_id", "VARCHAR"], ["object_type", "VARCHAR"], ["attribute", "VARCHAR"], ["value_num", "DOUBLE"], ["value_text", "VARCHAR"], ["valid_from", "TIMESTAMP"]]),
        ("o2o", "one row per object-to-object link", [["source_id", "VARCHAR"], ["target_id", "VARCHAR"], ["qualifier", "VARCHAR"]]),
    ]
    tables = [{"name": n, "grain": g, "columns": c} for n, g, c in base] + tables
    e2o = [r[0] for r in con.execute("select distinct qualifier from event_objects where qualifier <> '' order by 1").fetchall()]
    o2o_q = [r[0] for r in con.execute("select distinct qualifier from o2o where qualifier <> '' order by 1").fetchall()]
    ev_attrs = [r[0] for r in con.execute("select distinct attribute from event_attributes order by 1").fetchall()]
    dq = []
    if n_suspect:
        dq.append({
            "kind": "suspect_timestamps", "events": n_suspect,
            "note": f"{n_suspect} event(s) have timestamps far outside the log's main period (or missing); "
                    "cases containing them are flagged case_suspect and excluded from duration analyses.",
        })
    taxonomy = {
        "dataset_id": cfg.id,
        "title": cfg.title,
        "object_types": object_types,
        "activities": activities,
        "event_attributes": ev_attrs,
        "qualifiers": {"e2o": e2o, "o2o": o2o_q},
        "time_span": {
            "from": t0.isoformat() if t0 else None, "to": t1.isoformat() if t1 else None,
            "days": (t1 - t0).days if t0 and t1 else 0,
        },
        "n_events": n_events,
        "tables": tables,
        "case_types": {"default": cfg.case_types.default, "build": cfg.case_types.build, "families": cfg.case_types.families},
        "resource": {
            "kind": cfg.resource.kind if cfg.resource else None,
            "coverage_pct": round(100 * n_res / n_events, 1) if n_events else 0.0,
        },
        "money": [m.model_dump() for m in cfg.money],
        "data_quality": dq,
    }
    return taxonomy


def write_resource_variant(flat: Path) -> Path:
    """`flat_<ct>_res.parquet`: same log, but a missing resource reads "(unassigned)". pm4py's resource tools crash on nulls."""
    res = flat.with_name(flat.stem + "_res.parquet")
    c = duckdb.connect()
    c.execute(f"""copy (select * replace (coalesce(cast("org:resource" as varchar), '(unassigned)') as "org:resource")
                        from read_parquet({_lit(str(flat))})) to {_lit(str(res))} (format parquet)""")
    c.close()
    return res


def prepare_dataset(dataset_id: str, out_dir: Path | str | None = None, source: Path | str | None = None) -> Path:
    """Build `<out_dir>/ocel.duckdb`, `flat_<case_type>.parquet` and `taxonomy.json`. Returns out_dir."""
    cfg = get_dataset(dataset_id)
    out = Path(out_dir) if out_dir else cfg.prepared_dir
    out.mkdir(parents=True, exist_ok=True)
    src = Path(source) if source else cfg.source_path
    if not src.exists():
        raise FileNotFoundError(src)
    con = duckdb.connect(":memory:")
    try:
        con.execute("set threads = 2")
        con.execute(STAGING_DDL)
        if src.suffix == ".json":
            _load_json(con, src, cfg)
        else:
            _load_sqlite(con, src, cfg)
        _enrich(con, cfg)
        info = _derive(con, cfg)
        tax = _taxonomy(con, cfg, info)
        for ct in cfg.case_types.build:
            con.execute(
                f"""copy (select case_id as "case:concept:name", activity as "concept:name",
                                 ts as "time:timestamp", resource as "org:resource", event_id as "ocel:eid"
                          from {_q('case_events_' + ct)} where not case_suspect order by case_id, seq)
                    to {_lit(str(out / f'flat_{ct}.parquet'))} (format parquet)"""
            )
            write_resource_variant(out / f"flat_{ct}.parquet")
        db_file = out / "ocel.duckdb"
        db_file.unlink(missing_ok=True)
        con.execute(f"attach {_lit(str(db_file))} as final")
        keep = [r[0] for r in con.execute(
            "select table_name from information_schema.tables where table_schema='main' "
            "and table_name not like 'stg\\_%' escape '\\' and table_name not in ('events_base','ev_resource')"
        ).fetchall()]
        for t in keep:
            con.execute(f"create table final.{_q(t)} as select * from {_q(t)}")
        con.execute("detach final")
        (out / "taxonomy.json").write_text(json.dumps(tax, indent=1, default=str))
    finally:
        con.close()
    return out


def main() -> None:  # python -m observe.datasets.prepare om p2p ...
    import sys

    from observe.config import load_datasets

    ids = sys.argv[1:] or list(load_datasets())
    for i in ids:
        out = prepare_dataset(i)
        print(f"prepared {i} -> {out}")


if __name__ == "__main__":
    main()
