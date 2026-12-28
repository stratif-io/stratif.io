"""How a tool knows that a database is its own."""

import pytest

from services.analytics.backends import get_backend
from services.analytics.backends.base import TableInfo
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool


class OneTableForEachDay(Tool):
    """``needs`` has no name to give."""

    def fits(self, tables: Tables) -> bool:
        return any(name.startswith("events_2026") for name in tables)


@pytest.mark.parametrize(
    ("table", "prefixes"), [("events_20260101", [""]), ("orders", [])]
)
def test_a_tool_can_have_a_rule_of_its_own(table, prefixes):
    tool = OneTableForEachDay("A tool", needs={}, find=lambda *_: Found(""))
    tables = Tables(get_backend("sqlite"), None, [TableInfo(table)])
    assert [prefix for prefix, _ in tool.found_in(tables)] == prefixes
