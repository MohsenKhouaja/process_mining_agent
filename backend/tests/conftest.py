from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
DATA = REPO / "data"


def pytest_configure(config):
    config.addinivalue_line("markers", "golden: real data tests")


@pytest.fixture(scope="session")
def prepared_om(tmp_path_factory):
    """Build the OM dataset once per session (about 2 s)."""
    from observe.datasets.prepare import prepare_dataset

    out = tmp_path_factory.mktemp("om")
    prepare_dataset("om", out_dir=out)
    return out
