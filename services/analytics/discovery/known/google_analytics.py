"""Google Analytics 4 in BigQuery, and Firebase, whose export is the same.

There is a table for each day. What an event says is a list of keys and values,
``event_params``, and what the site knows of the person another one, ``user_properties``.
Read in https://support.google.com/analytics/answer/7029846.
"""

import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta

from services.analytics.discovery.ask import Ask, Option
from services.analytics.discovery.found import (
    CORE,
    Found,
    Property,
    column_for,
    name_for,
)
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool
from services.analytics.discovery.unknown import names

# The final table of a day, the one that Analytics 360 has sooner, and the one that grows
# all day long. A day can have the three: the first one is the best.
EXPORTS = ("events_*", "events_fresh_*", "events_intraday_*")
COLUMNS = {"event_timestamp", "event_name", "event_params", "user_id", "user_pseudo_id"}

AUTOMATIC = ("session_start", "first_visit", "first_open", "user_engagement")
KINDS = {
    "pages": ("Page views", ("page_view",)),
    "screens": ("Screens of an app", ("screen_view",)),
    "events": ("The other events", ()),
    "automatic": (f"What Google adds: {', '.join(AUTOMATIC)}", AUTOMATIC),
}

FIELDS = {
    "hostname": "device.web_info.hostname",
    "country": "geo.country",
    "region": "geo.region",
    "city": "geo.city",
    "device": "device.category",
    "browser": "device.web_info.browser",
    "os": "device.operating_system",
    "language": "device.language",
    "platform": "platform",
    "app_version": "app_info.version",
    "revenue": "ecommerce.purchase_revenue",
    # Where somebody came from the first time.
    "first_source": "traffic_source.source",
    "first_medium": "traffic_source.medium",
    "first_campaign": "traffic_source.name",
}
# And this time: a field, or a parameter in an old export.
CAMPAIGNS = {
    "utm_source": ("manual_source", "source"),
    "utm_medium": ("manual_medium", "medium"),
    "utm_campaign": ("manual_campaign_name", "campaign"),
    "utm_content": ("manual_content", "content"),
    "utm_term": ("manual_term", "term"),
}
FILTERS = ["country", "device", "hostname", "page", "utm_source", "browser", "os"]
# The keys that are read above, and those that only speak to Google.
NOT_SAID = re.compile(
    r"page_(location|title|referrer)|source|medium|campaign|content|term|entrances"
    r"|_?(ga|firebase|batch|debug|synthetic|first_open|ltv)_.*|engage.*"
    r"|session_engaged|ignore_referrer|\w*clid|gclsrc|srsltid"
)

TEXT, NUMBER = "value.string_value", "COALESCE(value.int_value, value.double_value)"
# Google writes "2026" as a number, and "winter" as a text.
BOTH = (
    f"COALESCE({TEXT}, CAST(value.int_value AS STRING), "
    "CAST(value.double_value AS STRING))"
)

SITE = r"r'^[^/]+//(?:www\.)?([^/:?#]+)'"
PATH = r"r'^[^/]+//[^/]+(/[^?#]*)'"

WHO = "NULLIF(e.user_id, '')"
SOMEBODY = f"COALESCE({WHO}, e.user_pseudo_id)"

# A query costs at least 10 MB for each table that it reads. The last week says what
# there is, and the last month gives the first numbers.
A_WEEK, A_MONTH = timedelta(days=6), timedelta(days=29)
# Above, a page is a value to filter on, and no longer an action with a name.
MANY_PAGES = 200
MANY_DATA = 40


@dataclass(frozen=True)
class Events:
    """What goes after SELECT: a source called ``e``, and a line for each condition."""

    source: str
    conditions: tuple[str, ...]

    def where(self, *conditions: str) -> "Events":
        return Events(self.source, (*self.conditions, *filter(None, conditions)))

    def __str__(self) -> str:
        return f"{self.source}\nWHERE {'\n  AND '.join(self.conditions)}"


def find(tables: Tables, ask: Ask) -> Found:
    exports, listed = _exports(tables), tables.conn.tables()
    newest = max(listed[name].table_id[-8:] for name in exports)
    today = datetime.strptime(newest, "%Y%m%d")
    week = _between(tables, exports, f"'{today - A_WEEK:%Y%m%d}'", f"'{newest}'")

    kinds = dict(tables.rows(f"SELECT e.event_name, COUNT(*) {week} GROUP BY 1"))
    chosen, counted = _counted(tables, kinds, ask)
    notes = [
        "Google bills at least 10 MB for each day that a question reads: 3.7 GB for a "
        "year, even for a small site. With all the days in one table, it is much less. "
        'The documentation says how to make it, in "What it costs".'
    ]
    if exports == ["events_*"]:
        notes.append(
            "Google writes a day the day after: today is empty. The streaming export "
            "of Google Analytics has it at once."
        )
    person, window = _person(tables, week, counted, notes)
    week = week.where(counted)

    values = _values(tables, exports, kinds)
    types = {"revenue": "number"}
    said = tables.written(values, str(week))
    properties = [Property(name, types.get(name, "string"), name) for name in said]
    for key, kind, value in _own(tables, week):
        name = name_for(key, {*CORE, *(one.name for one in properties)})
        path = column_for(name, {*CORE, *said})
        properties.append(Property(name, kind, path))
        said[path] = value

    when = "e.event_timestamp"
    if all("batch_event_index" in tables.table(name, "e") for name in exports):
        # The events of one request have the same time: a microsecond keeps their order.
        when += " + COALESCE(e.batch_event_index, 0)"
    columns = {
        "user_id": person,
        "timestamp": f"TIMESTAMP_MICROS({when})",
        "event_name": _name(tables, week, ask, chosen),
        **said,
    }
    days = (f"FORMAT_DATE('%Y%m%d', @{day}_day)" for day in ("first", "last"))
    events = _between(tables, exports, *days).where(f"{SOMEBODY} IS NOT NULL")
    if window:
        # What does not count can still say whose device it is.
        clauses = [str(events), counted and f"QUALIFY {counted}", window]
    else:
        clauses = [str(events.where(counted))]
    return Found(
        query=tables.select(columns, *clauses),
        properties=properties,
        filters=FILTERS,
        notes=notes,
        since=today - A_MONTH,
    )


def _exports(tables: Tables) -> list[str]:
    return [
        name
        for name in EXPORTS
        if name in tables and set(tables.table(name, "e")) >= COLUMNS
    ]


def _between(tables: Tables, exports: list[str], first: str, last: str) -> Events:
    """The events of some days: ``'20260131'``. One with several tables counts once."""
    here = f"{tables.conn.dataset.project}.{tables.conn.dataset.dataset_id}"
    if len(exports) == 1:
        days = f"_TABLE_SUFFIX BETWEEN {first} AND {last}"
        return Events(f"FROM `{here}.{exports[0]}` AS e", (days,))
    days = f"RIGHT(_TABLE_SUFFIX, 8) BETWEEN {first} AND {last}"
    # In the alphabet, the best table of a day is the first one.
    best = rf"""_TABLE_SUFFIX IN (
    SELECT MIN(SUBSTR(table_name, 8)) FROM `{here}.INFORMATION_SCHEMA.TABLES`
    WHERE REGEXP_CONTAINS(table_name, r'^events_(fresh_|intraday_)?\d{{8}}$')
    GROUP BY RIGHT(table_name, 8)
  )"""
    return Events(f"FROM `{here}.events_*` AS e", (days, best))


def _counted(tables: Tables, kinds: dict[str, int], ask: Ask) -> tuple[list[str], str]:
    """The kinds that count, and their SQL condition: nothing when they all do."""
    known = {name: kind for kind, (_, those) in KINDS.items() for name in those}
    counts = dict.fromkeys(KINDS, 0)
    for name, count in kinds.items():
        counts[known.get(name, "events")] += count
    options = [
        Option(value=kind, label=label, detail=f"{counts[kind]:,} in a week")
        for kind, (label, _) in KINDS.items()
        if counts[kind]
    ]
    if not options:
        return [], ""
    offered = [one.value for one in options]
    guess = [kind for kind in offered if kind != "automatic"] or offered
    chosen = ask.several("counted", "What counts?", options, guess)
    left_out = {*offered} - {*chosen}
    if not left_out:
        return chosen, ""
    # An event that is sent for the first time tomorrow is one of the others.
    others_count = "events" not in left_out
    listed = ", ".join(
        tables.backend.text(name)
        for name, kind in known.items()
        if (kind in left_out) == others_count
    )
    return chosen, f"e.event_name {'NOT IN' if others_count else 'IN'} ({listed})"


def _person(
    tables: Tables, week: Events, counted: str, notes: list[str]
) -> tuple[str, str]:
    """Who did it, as well as we know: SQL text, and the window that it reads."""
    signed, unknown = tables.rows(
        f"SELECT COUNT({WHO}), "
        f"COUNTIF({SOMEBODY} IS NULL AND {counted or 'TRUE'}) {week}"
    )[0]
    if unknown:
        notes.append(
            f"{unknown:,} events of the last week come from people who refused the "
            "cookies: nobody knows how many they are. They are left out."
        )
    if not signed:
        notes.append(
            "The site does not tell Google who signs in: a person is a browser, or a "
            "phone. Somebody who has both counts twice."
        )
        return "e.user_pseudo_id", ""
    notes.append(
        "What somebody does before signing in is theirs, once they sign in on the same "
        "device, in the same period. On a device that several people share, it is "
        "nobody's."
    )
    first, last = (f"{one}({WHO}) OVER same_device" for one in ("MIN", "MAX"))
    window = "WINDOW same_device AS (PARTITION BY e.user_pseudo_id)"
    owner = f"IF({first} = {last}, {first}, NULL)"
    return f"COALESCE({WHO}, {owner}, e.user_pseudo_id)", window


def _values(
    tables: Tables, exports: list[str], kinds: dict[str, int]
) -> dict[str, str]:
    """What each event can say: its page, its country, where people come from."""
    fields = set.intersection(
        *(
            set(tables.backend.get_columns_for_browse(tables.conn, name))
            for name in exports
        )
    )
    # Nobody comes from the site itself: they go from a page to another one.
    referrer, here = (
        f"REGEXP_EXTRACT({_param(key)}, {SITE})"
        for key in ("page_referrer", "page_location")
    )
    if "screen_view" not in kinds:
        place = _page()
    elif "page_view" not in kinds:
        place = f"COALESCE({_screen()})"
    else:
        place = f"COALESCE({_page()}, {_screen()})"
    return {
        "page": place,
        "page_title": _param("page_title", BOTH),
        "referrer": f"NULLIF({referrer}, {here})",
        **{name: f"e.{path}" for name, path in FIELDS.items() if path in fields},
        **{
            name: f"e.{path}" if path in fields else _param(key)
            for name, (field, key) in CAMPAIGNS.items()
            if (path := f"collected_traffic_source.{field}")
        },
    }


def _page() -> str:
    return f"REGEXP_EXTRACT({_param('page_location')}, {PATH})"


def _screen() -> str:
    """Two texts, for a COALESCE: the name of a screen, or else what it is made with."""
    return f"{_param('firebase_screen')}, {_param('firebase_screen_class')}"


def _own(tables: Tables, week: Events) -> Iterator[tuple[str, str, str]]:
    """What only this site says, the most common first: a name, a type and SQL text."""
    for holder, owner in (("event_params", ""), ("user_properties", "user_")):
        rows = Events(f"{week.source}, UNNEST(e.{holder}) AS p", week.conditions)
        keys = tables.rows(
            f"SELECT p.key, COUNT(NULLIF(p.{TEXT}, '')), "
            f"COUNT(COALESCE(p.value.int_value, p.value.double_value)) {rows} "
            "GROUP BY 1 ORDER BY COUNT(*) DESC, 1"
        )
        said = [
            (key, texts, numbers)
            for key, texts, numbers in keys
            if texts + numbers
            and not NOT_SAID.fullmatch(key)
            and not names.pointed_at(key)
            and not names.is_personal(key)
        ]
        for key, texts, numbers in said[:MANY_DATA]:
            kind = "string" if texts else "number"
            value = (BOTH if numbers else TEXT) if texts else NUMBER
            literal = tables.backend.text(key)
            yield f"{owner}{key}", kind, _one(holder, literal, value)


def _param(key: str, value: str = TEXT) -> str:
    return _one("event_params", f"'{key}'", value)


def _one(holder: str, key: str, value: str) -> str:
    """The value of a key. If an event has two of them, this is not an error."""
    return f"(SELECT {value} FROM UNNEST(e.{holder}) WHERE key = {key} LIMIT 1)"


def _name(tables: Tables, week: Events, ask: Ask, chosen: list[str]) -> str:
    """What an event is called: SQL text."""
    lines = []
    if "pages" in chosen:
        pages = tables.rows(
            f"SELECT {_page()}, COUNT(*) {week.where("e.event_name = 'page_view'")} "
            f"GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT {MANY_PAGES + 1}"
        )
        example = next((path for path, _ in pages if path and path != "/"), "/")
        options = [
            Option(value="path", label="Its page", detail=example),
            Option(value="one", label="The same name for all", detail="page view"),
        ]
        guess = "one" if len(pages) > MANY_PAGES else "path"
        name = {"path": f"COALESCE({_page()}, 'page view')", "one": "'page view'"}[
            ask.one("pages", "What is a page view called?", options, guess)
        ]
        lines.append(f"WHEN 'page_view' THEN {name}")
    if "screens" in chosen:
        lines.append(f"WHEN 'screen_view' THEN COALESCE({_screen()}, 'screen')")
    if not lines:
        return "e.event_name"
    return "\n    ".join(["CASE e.event_name", *lines, "ELSE e.event_name\n  END"])


class Export(Tool):
    def fits(self, tables: Tables) -> bool:
        return bool(_exports(tables))


TOOL = Export(name="Google Analytics 4", needs={}, find=find)
