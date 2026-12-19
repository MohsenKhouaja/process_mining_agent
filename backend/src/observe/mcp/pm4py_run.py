"""Run one pm4py server tool the way the product wants it: handles filled in, resource variant chosen, discover read back."""
from __future__ import annotations

from typing import Any

from observe.mcp.pm4py_catalog import READ_BACK, RESOURCE_TOOLS, Catalog
from observe.mcp.supervisor import McpResult

CATALOG = Catalog.from_snapshot()


def props(tool: str) -> dict[str, Any]:
    return CATALOG.all[tool]["input_schema"].get("properties", {})


async def call(handles: Any, dataset_id: str, case_type: str, tool: str, args: dict[str, Any], timeout: float = 120) -> McpResult:
    p = props(tool)
    return await handles.invoke(dataset_id, case_type, tool, args, need_log="log_id" in p, need_ocel="ocel_id" in p,
                                resource_variant=tool in RESOURCE_TOOLS, timeout=timeout)


async def run(handles: Any, dataset_id: str, case_type: str, tool: str, args: dict[str, Any],
              timeout: float = 120) -> tuple[McpResult, McpResult | None]:
    """The tool's reply, and for a discover_* tool its readable read-back (None when there is none)."""
    r = await call(handles, dataset_id, case_type, tool, args, timeout)
    if r.is_error or tool not in READ_BACK:
        return r, None
    follow, id_key, extra = READ_BACK[tool]
    handle = (r.structured or {}).get(id_key) if id_key else None
    if id_key and not handle:
        return r, None
    fargs = {**extra, **({id_key: handle} if id_key else {})}
    if id_key is None and "log_id" in args:
        fargs["log_id"] = args["log_id"]
    return r, await call(handles, dataset_id, case_type, follow, fargs, timeout)
