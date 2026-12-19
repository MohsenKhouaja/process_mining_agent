"""Wiring: per-dataset runtimes (taxonomy + query client + analysis/cost engines) for MCP or local DuckDB."""
from __future__ import annotations

from pathlib import Path

from observe.analyses.catalog import AnalysisEngine
from observe.config import get_dataset
from observe.cost.model import CostEngine
from observe.mcp.duck import DuckClient
from observe.mcp.handles import HandleManager
from observe.mcp.local import LocalDuck
from observe.mcp.supervisor import McpSupervisor
from observe.results.store import ResultStore
from observe.taxonomy import Taxonomy
from observe.tools.base import DatasetRuntime, Deps


def build_mcp_runtime(dataset_id: str, sup: McpSupervisor, handles: HandleManager) -> DatasetRuntime:
    cfg = get_dataset(dataset_id)
    tax = Taxonomy.load(cfg.prepared_dir)
    sql = DuckClient(sup, dataset_id)
    return DatasetRuntime(cfg, tax, sql, AnalysisEngine(sql, tax, cfg, handles), CostEngine(sql, tax, cfg), handles)


def build_local_runtime(dataset_id: str, prepared_dir: Path | None = None, with_pm4py: object | None = None) -> DatasetRuntime:
    cfg = get_dataset(dataset_id)
    d = Path(prepared_dir) if prepared_dir else cfg.prepared_dir
    tax = Taxonomy.load(d)
    sql = LocalDuck(d / "ocel.duckdb")
    return DatasetRuntime(cfg, tax, sql, AnalysisEngine(sql, tax, cfg, with_pm4py), CostEngine(sql, tax, cfg))  # type: ignore[arg-type]


def build_local_deps(dataset_ids: list[str], store_path: Path | str, prepared: dict[str, Path] | None = None) -> Deps:
    prepared = prepared or {}
    return Deps({d: build_local_runtime(d, prepared.get(d)) for d in dataset_ids}, ResultStore(store_path))
