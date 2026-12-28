"""What the names of the columns suggest."""

import json
from pathlib import Path

import pytest

from services.analytics.services.categories import PATTERNS, infer_category

INTERFACE = Path(__file__).parents[3] / "apps/analytics/frontend/config"


@pytest.mark.parametrize(
    ("name", "category"),
    [
        ("country", "geography"),
        ("ville", "geography"),
        ("origine", "marketing"),
        ("source", "marketing"),
        ("utmSource", "marketing"),
        ("resource_type", "other"),
        ("os", "device"),
        ("os_name", "device"),
        ("hostname", "other"),
        ("cost", "other"),
    ],
)
def test_a_name_suggests_a_category(name, category):
    assert infer_category(name) == category


def test_the_interface_has_the_same_patterns():
    known = json.loads((INTERFACE / "dimension-categories.json").read_text())
    named = {one["id"]: one["patterns"] for one in known if one["patterns"]}
    assert named == dict(PATTERNS)
