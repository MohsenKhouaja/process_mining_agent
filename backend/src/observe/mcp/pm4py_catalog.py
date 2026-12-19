"""The pm4py MCP server's tool list: what the model may call, how it is described in the prompt, and argument checks.

The server (pinned in `supervisor.default_specs`) is the source of truth. `pm4py_tools.json` (next to this file) is a snapshot of
its `list_tools()` so the prompt is deterministic, cacheable and testable without a subprocess. Refresh it with
`python -m observe.mcp.pm4py_catalog --refresh` after bumping the pinned version.
"""
from __future__ import annotations

import difflib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

SNAPSHOT = Path(__file__).with_name("pm4py_tools.json")

#: Handles we load and inject ourselves; the model never has to know or pass them.
INJECTED = {"log_id": "event log (flat, for the chosen case notion)", "ocel_id": "the dataset's object-centric log"}

#: Server tools we do NOT hand to the model, with the reason. Everything else is exposed.
DENY: dict[str, str] = {
    **{n: "renders a diagram; the product shows business insights, never process diagrams" for n in (
        "visualize_ocdfg", "visualize_oc_petri_net", "visualize_petri_net", "visualize_dfg", "visualize_process_tree",
        "visualize_bpmn", "visualize_powl", "visualize_dotted_chart", "visualize_performance_spectrum")},
    "render_report": "writes files on the server",
    "export_log": "writes files on the server",
    "export_ocel": "writes files on the server",
    "list_workspace": "lists server files",
    "set_domain_context": "reads files from the server",
    "get_domain_context": "only useful with set_domain_context",
    "load_event_log": "logs are loaded by us (prepared, sorted Parquet per case notion)",
    "load_ocel": "the dataset's OCEL is loaded by us",
    "ping": "health check only",
    "get_cycle_time": "returns 0.0 on our logs; use get_case_durations",
}

#: Tools that read the resource column; they get a variant of the log where a missing resource is "(unassigned)"
#: because pm4py's resource code crashes on nulls.
RESOURCE_TOOLS = {"discover_handover_network", "discover_working_together_network", "discover_subcontracting_network",
                  "discover_activity_based_resource_similarity", "discover_organizational_roles"}

#: Discover tools return only a handle; we read it back in the same call so one model call yields the insight.
#: discover -> (abstract tool, the handle argument it takes or None when it reads the same log, extra args).
READ_BACK: dict[str, tuple[str, str | None, dict[str, Any]]] = {
    **{n: ("abstract_sna", "sna_id", {"top_k": 30}) for n in (
        "discover_handover_network", "discover_working_together_network", "discover_subcontracting_network",
        "discover_activity_based_resource_similarity")},
    "discover_temporal_profile": ("abstract_temporal_profile", "temporal_profile_id", {}),
    "discover_declare": ("abstract_declare", "declare_id", {}),
    "discover_log_skeleton": ("abstract_log_skeleton", "log_skeleton_id", {}),
    "discover_petri_net": ("abstract_petri_net", "petri_id", {}),
    "discover_dfg": ("abstract_dfg", None, {"include_performance": True}),
    "discover_ocdfg": ("abstract_ocdfg", None, {"include_performance": True}),
}

GROUPS: list[tuple[str, tuple[str, ...]]] = [
    ("Who hands work to whom (manual handovers: prime automation candidates)", ("discover_handover_network", "discover_working_together_network", "discover_subcontracting_network",
                            "discover_activity_based_resource_similarity", "discover_organizational_roles", "abstract_sna")),
    ("Inspect the log", ("describe_log", "get_variants", "get_start_end_activities", "get_case_durations", "sample_case_ids", "abstract_case",
                         "abstract_log_features", "abstract_log_attributes", "abstract_stream")),
    ("Read the process as text straight from the log (no id needed)", ("abstract_dfg", "abstract_variants")),
    ("Discover (one call returns the readable result; abstract_* re-reads an id you already have)", (
        "discover_temporal_profile", "discover_dfg", "discover_declare", "discover_log_skeleton", "discover_petri_net",
        "abstract_temporal_profile", "abstract_declare", "abstract_log_skeleton", "abstract_petri_net",
        "discover_process_tree", "discover_bpmn", "discover_powl", "convert_model", "simulate_log")),
    ("Conformance", ("conformance_token_replay", "conformance_alignments")),
    ("Narrow the log (returns a new log_id to pass to later calls)", ("filter_variants", "filter_time_range", "filter_attribute_values",
                                                                      "filter_case_size", "filter_case_performance")),
    ("Object-centric (the dataset's OCEL)", ("describe_ocel", "abstract_ocel", "discover_ocdfg", "abstract_ocdfg", "discover_oc_petri_net",
                                             "flatten_ocel", "filter_ocel_time_range", "filter_ocel_attribute", "filter_ocel_object_types",
                                             "filter_ocel_cc")),
]


def _first_sentence(desc: str, limit: int = 150) -> str:
    d = " ".join((desc or "").split())
    for stop in (". ", ".\n"):
        if stop in d:
            d = d.split(stop)[0]
            break
    d = d.rstrip(".")
    return d if len(d) <= limit else d[: limit - 1].rstrip() + "…"


def _arg_sig(schema: dict[str, Any]) -> str:
    props, req = schema.get("properties", {}), set(schema.get("required", []))
    parts = []
    for k in props:
        if k in INJECTED:
            continue
        parts.append(k if k in req else f"{k}?")
    return ", ".join(parts)


@dataclass
class Catalog:
    server: str
    all: dict[str, dict[str, Any]]

    @classmethod
    def from_snapshot(cls, path: Path = SNAPSHOT) -> "Catalog":
        raw = json.loads(path.read_text())
        return cls(raw["server"], {t["name"]: t for t in raw["tools"]})

    @property
    def exposed(self) -> dict[str, dict[str, Any]]:
        return {n: t for n, t in self.all.items() if n not in DENY}

    def ordered_names(self) -> list[str]:
        """Exposed tool names in prompt order (grouped, most business-relevant first), then any the groups miss."""
        grouped = [n for _, names in GROUPS for n in names if n in self.exposed]
        return grouped + [n for n in self.exposed if n not in grouped]

    def prompt_block(self) -> str:
        ex = self.exposed
        lines = [f"pm4py tools ({self.server}); call them with the `pm4py` tool as pm4py(tool, args). `?` marks optional arguments. "
                 "log_id / ocel_id are filled in for you, from `case_type` (default: the dataset's default case notion)."]
        seen: set[str] = set()
        for title, names in GROUPS:
            rows = [n for n in names if n in ex]
            if not rows:
                continue
            lines.append(f"\n{title}:")
            for n in rows:
                seen.add(n)
                lines.append(self._line(n))
        rest = [n for n in ex if n not in seen]
        if rest:
            lines.append("\nOther:")
            lines += [self._line(n) for n in rest]
        return "\n".join(lines)

    def _line(self, n: str) -> str:
        t = self.exposed[n]
        back = f" [returns the readable result: read back with {READ_BACK[n][0]} in the same call]" if n in READ_BACK else ""
        return f"- {n}({_arg_sig(t['input_schema'])}): {_first_sentence(t.get('description', ''))}{back}"

    def normalize(self, tool: str, args: dict[str, Any]) -> dict[str, Any]:
        """Drop a stray model handle (dfg_id, ocdfg_id, ...) given to a tool that reads the log itself instead of a handle.

        The model naturally passes discover_dfg's dfg_id to abstract_dfg; that tool reads the log, so the id is noise, not an error.
        """
        if tool not in self.exposed:
            return args
        props = self.exposed[tool]["input_schema"].get("properties", {})
        if not ({"log_id", "ocel_id"} & set(props)):
            return args
        return {k: v for k, v in args.items() if k in props or not k.endswith("_id")}

    def validate(self, tool: str, args: dict[str, Any]) -> str | None:
        """None if the call is well-formed, else a message the model can act on."""
        ex = self.exposed
        if tool not in ex:
            near = difflib.get_close_matches(tool, list(ex), n=3, cutoff=0.5)
            hint = f" Did you mean: {', '.join(near)}?" if near else ""
            why = f" ({DENY[tool]})" if tool in DENY else ""
            return f"Unknown pm4py tool '{tool}'{why}.{hint}"
        schema = ex[tool]["input_schema"]
        props, req = schema.get("properties", {}), schema.get("required", [])
        extra = [k for k in args if k not in props]
        if extra:
            return f"{tool}: unexpected argument(s) {', '.join(extra)}. Arguments: {_arg_sig(schema) or '(none)'}."
        missing = [k for k in req if k not in args and k not in INJECTED]
        if missing:
            how = {"petri_id": "run discover_petri_net first and pass its petri_id", "dfg_id": "run discover_dfg first and pass its dfg_id",
                   "temporal_profile_id": "run discover_temporal_profile first", "sna_id": "run a discover_*_network tool first",
                   "declare_id": "run discover_declare first", "log_skeleton_id": "run discover_log_skeleton first",
                   "source_id": "pass the id of a discovered model", "model_id": "pass the id of a discovered model"}
            tips = "; ".join(f"{m}: {how[m]}" for m in missing if m in how)
            return f"{tool}: missing required argument(s) {', '.join(missing)}." + (f" ({tips})" if tips else "") + f" Arguments: {_arg_sig(schema)}."
        return None


def _refresh() -> None:  # pragma: no cover - needs network + uvx
    import asyncio

    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client

    from observe.mcp.supervisor import default_specs

    spec = next(s for s in default_specs(["om"]) if s.name == "pm4py")

    async def go() -> None:
        async with stdio_client(StdioServerParameters(command=spec.command, args=spec.args)) as (r, w):
            async with ClientSession(r, w) as s:
                await s.initialize()
                ts = (await s.list_tools()).tools
                server = " ".join([spec.command, *spec.args]).split("pm4py-mcp")[-1]
                SNAPSHOT.write_text(json.dumps({"server": f"pm4py-mcp{server}".strip(), "tools": [
                    {"name": t.name, "description": t.description, "input_schema": t.input_schema} for t in ts]}, indent=1))
                print(f"wrote {len(ts)} tools to {SNAPSHOT}")

    asyncio.run(go())


if __name__ == "__main__":  # pragma: no cover
    import sys

    if "--refresh" in sys.argv:
        _refresh()
    else:
        print(Catalog.from_snapshot().prompt_block())
