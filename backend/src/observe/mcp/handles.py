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

    async def ensure_log(self, dataset_id: str, case_type: str) -> str:
        key = (dataset_id, case_type)
        if key in self._cache:
            return self._cache[key]
        path = get_dataset(dataset_id).prepared_dir / f"flat_{case_type}.parquet"
        r = await self.sup.call(self.server, "load_event_log", {"path": str(path), "format": "parquet"}, timeout=120)
        if r.is_error or not r.structured or "log_id" not in r.structured:
            raise RuntimeError(f"pm4py could not load {path.name}: {r.text[:200]}")
        self._cache[key] = r.structured["log_id"]
        return self._cache[key]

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
