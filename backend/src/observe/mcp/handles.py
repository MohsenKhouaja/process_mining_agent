"""pm4py handle manager: the pm4py MCP expires handles 1 h after insertion, so reload transparently."""
from __future__ import annotations

import json
from typing import Any

from observe.config import get_dataset
from observe.mcp.supervisor import McpResult, McpSupervisor, TransientToolError

EXPIRED_MARKERS = ("HandleNotFound", "may have expired", "No artifact for handle")


class HandleManager:
    def __init__(self, sup: McpSupervisor, server: str = "pm4py"):
        self.sup, self.server = sup, server
        self._cache: dict[tuple[str, str], str] = {}
        self._issued: set[str] = set()   # every base log / OCEL handle we ever loaded, including expired ones

    def is_base_handle(self, handle: object) -> bool:
        """True for a handle we loaded ourselves (not one a filter_* tool derived), so it can be refilled safely."""
        return isinstance(handle, str) and handle in self._issued

    async def ensure_log(self, dataset_id: str, case_type: str, variant: str = "") -> str:
        """Handle of the flat log. `variant="res"` is the log with missing resources spelled out (for resource tools)."""
        key = (dataset_id, case_type) if not variant else (dataset_id, case_type, variant)
        if key in self._cache:
            return self._cache[key]
        path = get_dataset(dataset_id).prepared_dir / f"flat_{case_type}{'_' + variant if variant else ''}.parquet"
        r = await self.sup.call(self.server, "load_event_log", {"path": str(path), "format": "parquet"}, timeout=120)
        if r.is_error or not r.structured or "log_id" not in r.structured:
            raise RuntimeError(f"pm4py could not load {path.name}: {r.text[:200]}")
        self._cache[key] = r.structured["log_id"]
        self._issued.add(self._cache[key])
        return self._cache[key]

    async def ensure_ocel(self, dataset_id: str) -> str:
        """Handle of the dataset's object-centric log, loaded from the original OCEL file."""
        key = (dataset_id, "__ocel__")
        if key in self._cache:
            return self._cache[key]
        path = get_dataset(dataset_id).source_path
        r = await self.sup.call(self.server, "load_ocel", {"path": str(path)}, timeout=180)
        if r.is_error or not r.structured or "ocel_id" not in r.structured:
            raise RuntimeError(f"pm4py could not load {path.name}: {r.text[:200]}")
        self._cache[key] = r.structured["ocel_id"]
        self._issued.add(self._cache[key])
        return self._cache[key]

    async def invoke(self, dataset_id: str, case_type: str, tool: str, args: dict[str, Any], *, need_log: bool,
                     need_ocel: bool, resource_variant: bool = False, timeout: float = 120) -> McpResult:
        """Call any pm4py tool, filling in log_id / ocel_id (reloading them once if the server forgot them)."""
        variant = "res" if resource_variant else ""
        for attempt in (0, 1):
            full = dict(args)
            if need_log and "log_id" not in full:
                full["log_id"] = await self.ensure_log(dataset_id, case_type, variant)
            if need_ocel and "ocel_id" not in full:
                full["ocel_id"] = await self.ensure_ocel(dataset_id)
            try:
                r = await self.sup.call(self.server, tool, full, timeout=timeout)
            except TransientToolError:
                self.forget_all()
                raise
            injected = (need_log and "log_id" not in args) or (need_ocel and "ocel_id" not in args)
            if r.is_error and injected and attempt == 0 and any(m in r.text for m in EXPIRED_MARKERS):
                self._cache.pop((dataset_id, case_type) if not variant else (dataset_id, case_type, variant), None)
                self._cache.pop((dataset_id, "__ocel__"), None)
                continue
            return r
        return r  # pragma: no cover

    async def call_with_log(self, dataset_id: str, case_type: str, tool: str, args: dict[str, Any],
                            timeout: float = 120) -> McpResult:
        for attempt in (0, 1):
            log_id = await self.ensure_log(dataset_id, case_type)
            try:
                r = await self.sup.call(self.server, tool, {"log_id": log_id, **args}, timeout=timeout)
            except TransientToolError:
                self.forget_all()  # a restarted pm4py has lost every handle
                raise
            if r.is_error and any(m in r.text for m in EXPIRED_MARKERS) and attempt == 0:
                self._cache.pop((dataset_id, case_type), None)
                continue
            return r
        return r  # pragma: no cover

    async def preload(self, dataset_ids: list[str]) -> None:
        for d in dataset_ids:
            await self.ensure_log(d, get_dataset(d).case_types.default)

    def forget_all(self) -> None:
        """After a pm4py restart every handle is gone."""
        self._cache.clear()
