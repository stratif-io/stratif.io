"""What the names of the columns suggest."""

import pytest

from services.analytics.api.connections.schema_detect import infer_category


@pytest.mark.parametrize(
    ("name", "category"),
    [
        ("country", "geography"),
        ("ville", "geography"),
        ("origine", "marketing"),
        ("os", "device"),
        ("os_name", "device"),
        ("hostname", "other"),
        ("cost", "other"),
    ],
)
def test_a_name_suggests_a_category(name, category):
    assert infer_category(name) == category
