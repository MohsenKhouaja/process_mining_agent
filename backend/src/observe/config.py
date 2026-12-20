"""Environment, dataset registry and model price table."""
from __future__ import annotations

import os
from functools import lru_cache
from typing import Literal
from pathlib import Path

import yaml
from pydantic import BaseModel, Field

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent


def data_root() -> Path:
    return Path(os.environ.get("OBSERVE_DATA_ROOT", REPO_ROOT))


def prepared_root() -> Path:
    """Where `<id>/ocel.duckdb` lives."""
    return Path(os.environ.get("OBSERVE_PREPARED_DIR", REPO_ROOT / "datasets"))


class CaseTypes(BaseModel):
    default: str
    build: list[str]
    families: dict[str, str] = Field(default_factory=dict)
    # case type -> event attribute naming the case (for logs where not every event links to the case object)
    from_attribute: dict[str, str] = Field(default_factory=dict)


class ResourceConfig(BaseModel):
    kind: str  # "object" | "event_attribute"
    object_types: list[str] = []
    qualifier_priority: list[str] = []
    attribute: str | None = None
    null_values: list[str] = []


class LinkRule(BaseModel):
    """Link objects of two types whose events carry the same value of an event attribute (for logs without o2o links)."""
    source: str
    target: str
    attribute: str
    qualifier: str = ""


class ObjectEnrichment(BaseModel):
    """Repairs for OCEL files whose objects are bare: applied at prepare time, before the canonical tables are built."""
    rename_object_types: dict[str, str] = Field(default_factory=dict)          # snake_case type -> new name
    links: list[LinkRule] = []
    # object type -> {event attribute: column on <type>_current}; latest non-empty value over the object's events
    attributes_from_events: dict[str, dict[str, str]] = Field(default_factory=dict)
    null_values: list[str] = []                                                # event attribute values meaning "empty"


class MoneyAttr(BaseModel):
    object_type: str
    attribute: str
    grain: str = ""


class DatasetConfig(BaseModel):
    id: str = ""
    title: str
    short: str
    description: str
    source: str
    attribution: str
    unit_label: str
    strip_sap_suffix: bool = False
    case_types: CaseTypes
    resource: ResourceConfig | None = None
    money: list[MoneyAttr] = []
    enrich: ObjectEnrichment = ObjectEnrichment()
    notes: str = ""                  # dataset-specific guidance for the model (joins, gotchas), shown in its dataset block
    about: dict | None = None        # story, starter questions, etc. for the UI
    kind: Literal["real", "simulated"] = "simulated"   # real (anonymised) event log or a simulated company

    @property
    def source_path(self) -> Path:
        return data_root() / self.source

    @property
    def prepared_dir(self) -> Path:
        return prepared_root() / self.id

    @property
    def duckdb_path(self) -> Path:
        return self.prepared_dir / "ocel.duckdb"


@lru_cache(maxsize=1)
def load_datasets() -> dict[str, DatasetConfig]:
    raw = yaml.safe_load((BACKEND_DIR / "datasets.yaml").read_text())
    return {k: DatasetConfig(id=k, **v) for k, v in raw.items()}


def get_dataset(dataset_id: str) -> DatasetConfig:
    try:
        return load_datasets()[dataset_id]
    except KeyError:
        raise KeyError(f"unknown dataset {dataset_id!r}") from None


# Datasets served by the live demo (the others stay prepared and tested but are off by default).
def served_dataset_ids() -> list[str]:
    ids = os.environ.get("OBSERVE_DATASETS")
    all_ids = list(load_datasets())
    if not ids:
        return all_ids
    return [i for i in ids.split(",") if i in load_datasets()]
