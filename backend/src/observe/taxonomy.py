"""Cached `taxonomy.json` per dataset: the schema/vocabulary the tools and warnings rely on."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


def sanitize(name: object, cap: int = 120) -> str:
    """Names come from data: strip control chars and angle brackets, collapse whitespace, cap length."""
    s = re.sub(r"[\x00-\x1f\x7f<>]", " ", str(name))
    s = re.sub(r"\s+", " ", s).strip()
    return s if len(s) <= cap else s[: cap - 1] + "…"


@dataclass
class Taxonomy:
    raw: dict[str, Any]
    activities: list[str] = field(default_factory=list)
    object_types: list[str] = field(default_factory=list)
    qualifiers: list[str] = field(default_factory=list)
    attributes: list[str] = field(default_factory=list)

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> Taxonomy:
        attrs = sorted({a["name"] for o in d["object_types"] for a in o["attributes"]} | set(d.get("event_attributes", [])))
        return cls(
            raw=d,
            activities=[a["name"] for a in d["activities"]],
            object_types=[o["name"] for o in d["object_types"]],
            qualifiers=sorted(set(d["qualifiers"]["e2o"]) | set(d["qualifiers"]["o2o"])),
            attributes=attrs,
        )

    @classmethod
    def load(cls, prepared_dir: Path) -> Taxonomy:
        return cls.from_dict(json.loads((Path(prepared_dir) / "taxonomy.json").read_text()))

    @property
    def dataset_id(self) -> str:
        return self.raw["dataset_id"]

    def case_type_for(self, family: str | None) -> str:
        ct = self.raw["case_types"]
        if family and family in ct["families"]:
            return ct["families"][family]
        return ct["default"]

    @property
    def case_types(self) -> list[str]:
        return list(self.raw["case_types"]["build"])
