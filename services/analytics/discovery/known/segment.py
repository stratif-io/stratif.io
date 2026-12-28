"""Segment and RudderStack: one schema per source, one table per event.

``tracks`` has every event, without what it says: this is in the table of the event, that
has the same columns and its own. Read in the documentation of RudderStack, whose tables
are those of Segment.
"""

from collections.abc import Iterator
from dataclasses import dataclass

from services.analytics.discovery.ask import Ask, Option
from services.analytics.discovery.found import (
    CORE,
    Found,
    Property,
    column_for,
    name_for,
)
from services.analytics.discovery.tables import Table, Tables
from services.analytics.discovery.tool import Tool
from services.analytics.discovery.unknown import names

KINDS = {
    "tracks": "Events that the site sends",
    "pages": "Page views",
    "screens": "Screens of an app",
}
# What is known of the moment. Of two columns with one name, the last one is better.
CONTEXT = {
    "context_page_path": "page",
    "context_page_title": "page_title",
    "context_page_referrer": "referrer",
    "context_page_referring_domain": "referrer",
    "context_campaign_source": "utm_source",
    "context_campaign_medium": "utm_medium",
    "context_campaign_name": "utm_campaign",
    "context_campaign_content": "utm_content",
    "context_campaign_term": "utm_term",
    "context_device_type": "device",
    "context_os_name": "os",
    "context_app_name": "app",
    "context_app_version": "app_version",
    "context_locale": "language",
}
FILTERS = ["utm_source", "device", "os", "language", "app_version"]

# Above, a page is a value to filter on, and no longer an action with a name.
MANY_PAGES = 200
# The others are still events, without what they say.
MANY_TABLES = 20
MANY_DATA = 40


@dataclass(frozen=True)
class Rows:
    """The rows of a table that count, and what they are called: SQL texts."""

    source: str
    table: Table
    event_name: str
    where: str = ""


def find(tables: Tables, ask: Ask) -> Found:
    text = tables.backend.cast_to_text
    rows = _counted(tables, ask)
    traits = _traits(tables)
    said = _said(tables, rows, {prop.path for prop in traits.values()})

    # Several tables give one type to each column: a text.
    union = "\nUNION ALL\n".join(
        tables.select(
            {
                "anonymous_id": text(one.table.get("anonymous_id", "NULL")),
                "signed_in_as": text(one.table.get("user_id", "NULL")),
                "timestamp": one.table["timestamp"],
                "event_name": one.event_name,
                **{
                    prop.path: text(one.table.get(column, "NULL"))
                    for column, prop in said.items()
                },
            },
            f"FROM {one.table.of_period}",
            one.where,
        )
        for one in rows
    )
    person, joins = _person(tables)
    if traits:
        user = tables.table("users", "u")
        joins.append(f"LEFT JOIN {user} ON {text(user['id'])} = {person}")
    columns = {
        "user_id": person,
        **{
            name: f"e.{tables.quoted(name)}"
            for name in (
                "timestamp",
                "event_name",
                *(one.path for one in said.values()),
            )
        },
        **{prop.path: user[column] for column, prop in traits.items()},
    }
    return Found(
        query=tables.select(columns, f"FROM (\n{_indented(union)}\n) AS e", *joins),
        properties=[*said.values(), *traits.values()],
        filters=[*(one.name for one in traits.values()), *FILTERS],
        notes=[
            "What somebody does before signing in is theirs, once they sign in on the "
            "same device. On a device that several people share, it is nobody's."
        ],
    )


def _person(tables: Tables) -> tuple[str, list[str]]:
    """Who did it, as well as we know: SQL text, and the join that it reads."""
    texts, joins = [f"NULLIF(e.{tables.quoted('signed_in_as')}, '')"], []
    device = f"e.{tables.quoted('anonymous_id')}"
    if "identifies" in tables:
        call = tables.table("identifies", "i")
        user = tables.backend.cast_to_text(call["user_id"])
        owners = tables.select(
            {"device": call["anonymous_id"], "owner": f"MIN({user})"},
            f"FROM {call}",
            f"GROUP BY {call['anonymous_id']}",
            f"HAVING COUNT(DISTINCT {user}) = 1",
        )
        same = f"d.{tables.quoted('device')} = {device}"
        joins.append(f"LEFT JOIN (\n{_indented(owners)}\n) AS d ON {same}")
        texts.append(f"NULLIF(d.{tables.quoted('owner')}, '')")
    return f"COALESCE({', '.join([*texts, device])})", joins


def _counted(tables: Tables, ask: Ask) -> list[Rows]:
    counts = {
        name: tables.rows(f"SELECT COUNT(*) FROM {tables.table(name, 't')}")[0][0]
        for name in KINDS
        if name in tables
    }
    options = [
        Option(value=name, label=KINDS[name], detail=f"{count:,}")
        for name, count in counts.items()
        if count
    ]
    everything = [option.value for option in options]
    chosen = ask.several("counted", "What counts?", options, everything)
    rows = list(_events(tables)) if "tracks" in chosen or not chosen else []
    if "pages" in chosen:
        name = _name_of_a_page(tables, ask)
        rows.append(Rows("pages", tables.table("pages", "t"), name))
    if "screens" in chosen:
        screen, name = tables.table("screens", "t"), tables.backend.text("screen")
        if "name" in screen:
            name = f"COALESCE({screen['name']}, {name})"
        rows.append(Rows("screens", screen, name))
    return rows


def _events(tables: Tables) -> Iterator[Rows]:
    """Those that say something are read in their own table, the others in ``tracks``."""
    every = tables.table("tracks", "t")
    events = [
        event
        for event, _ in tables.rows(
            f"SELECT {every['event']}, COUNT(*) FROM {every} WHERE {every['event']} "
            "IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1"
        )
    ]
    speak = [event for event in events if _own(tables, event.lower())][:MANY_TABLES]
    for event in speak:
        table = tables.table(event.lower(), "t")
        yield Rows(event.lower(), table, table["event_text"])
    if len(speak) < len(events) or not events:
        others = ", ".join(map(tables.backend.text, speak))
        where = f"WHERE {every['event']} NOT IN ({others})" if speak else ""
        yield Rows("tracks", every, every["event_text"], where)


def _own(tables: Tables, name: str) -> dict[str, str]:
    """What an event says, and ``tracks`` does not, with its type."""
    if name not in tables:
        return {}
    table, common = tables.table(name, "t"), tables.table("tracks", "t")
    sample = tables.sample(name)
    return {
        column: table.type_of(column)
        for column in table
        if column not in common
        and sample[column].high
        and table.type_of(column) != "timestamp"
        and not names.pointed_at(column)
        # Alone, it is the name of a product, and not of somebody.
        and (column == "name" or not names.is_personal(column))
    }


def _said(tables: Tables, rows: list[Rows], taken: set[str]) -> dict[str, Property]:
    """The columns that say something, and what they become."""
    taken = {*CORE, "anonymous_id", *taken}
    context = {
        name: column
        for column, name in CONTEXT.items()
        if any(
            column in one.table and tables.sample(one.source)[column].high
            for one in rows
        )
    }
    said = {
        column: Property(name, "string", column_for(name, taken))
        for name, column in context.items()
    }
    types: dict[str, set[str]] = {}
    for one in rows:
        if one.source not in KINDS:
            for column, kind in _own(tables, one.source).items():
                types.setdefault(column, set()).add(kind)
    for column, kinds in list(types.items())[:MANY_DATA]:
        kind = kinds.pop() if len(kinds) == 1 else "string"
        name = name_for(column, taken | {prop.name for prop in said.values()})
        path = column_for(name, taken | {prop.path for prop in said.values()})
        said[column] = Property(name, kind, path)
    return said


def _traits(tables: Tables) -> dict[str, Property]:
    """What is known of the people who signed in, when it puts them in groups."""
    if "users" not in tables:
        return {}
    user, sample = tables.table("users", "u"), tables.sample("users")
    return {
        column: Property(f"user_{column}", user.type_of(column), f"user_{column}")
        for column in user
        if sample[column].is_list
        and user.type_of(column) in ("string", "boolean")
        and not column.startswith("context_")
        and not names.pointed_at(column)
        and not names.is_personal(column)
    }


def _name_of_a_page(tables: Tables, ask: Ask) -> str:
    """What a page view is called: SQL text."""
    page, sample = tables.table("pages", "t"), tables.sample("pages")
    labels = {"name": "Its name", "path": "Its page"}
    said = [column for column in labels if column in page and sample[column].high]
    options = [
        Option(value=column, label=labels[column], detail=_example(tables, column))
        for column in said
    ]
    options.append(
        Option(value="one", label="The same name for all", detail="page view")
    )
    is_named = "name" in said and 2 * sample["name"].filled > sample["id"].filled
    is_short = "path" in said and sample["path"].values <= MANY_PAGES
    guess = "name" if is_named else "path" if is_short else "one"
    chosen = ask.one("pages", "What is a page view called?", options, guess)
    same = tables.backend.text("page view")
    texts = [page[column] for column in said if column == chosen or chosen == "name"]
    return f"COALESCE({', '.join([*texts, same])})" if texts else same


def _example(tables: Tables, column: str) -> str:
    """The most common page, but the first one."""
    page = tables.table("pages", "t")
    found = tables.rows(
        f"SELECT {page[column]}, COUNT(*) FROM {page} WHERE {page[column]} <> '/' "
        "GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 1"
    )
    return found[0][0] if found else "/"


def _indented(query: str) -> str:
    return "\n".join(f"  {line}" for line in query.split("\n"))


TOOL = Tool(
    name="Segment or RudderStack",
    needs={"tracks": {"id", "event", "event_text", "timestamp", "received_at"}},
    find=find,
)
