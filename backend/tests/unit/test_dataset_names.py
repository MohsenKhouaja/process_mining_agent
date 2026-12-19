"""What the UI shows for each dataset: a plain description of the business, never a dataset code."""
import re

import pytest

from observe.api.app import dataset_entry
from observe.config import load_datasets

CRYPTIC = re.compile(r"\bBPI\b|bpic|\bP2P\b|\bOCEL\b|edition|\(20\d\d\)|order management|procure-to-pay|container logistics", re.I)


@pytest.mark.parametrize("ds", list(load_datasets()))
def test_ui_names_describe_the_business_without_dataset_codes(ds):
    d = dataset_entry(ds)
    for field in ("title", "shortTitle", "description", "story"):
        assert d.get(field), f"{ds}: {field} is empty"
        assert not CRYPTIC.search(d[field]), f"{ds}: {field} = {d[field]!r}"
    assert len(d["shortTitle"]) <= 28                      # fits the dataset picker and the history list


def test_every_business_is_distinct():
    titles = [dataset_entry(ds)["shortTitle"] for ds in load_datasets()]
    assert len(set(titles)) == len(titles)
