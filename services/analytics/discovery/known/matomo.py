"""Matomo: one row per page view or event, and one per goal that somebody reached.

What is known of a visitor is in ``log_visit``. The addresses, the titles and the names of
the events are in ``log_action``. Read in the code of Matomo 5.
"""

from dataclasses import dataclass, replace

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

# What a text of ``log_action`` is.
PAGE, OUTLINK, DOWNLOAD, TITLE, SEARCH, EVENT, LABEL = 1, 2, 3, 4, 8, 10, 12

DEVICES = dict(
    enumerate(
        [
            "desktop",
            "smartphone",
            "tablet",
            "feature phone",
            "console",
            "tv",
            "car browser",
            "smart display",
            "camera",
            "portable media player",
            "phablet",
            "smart speaker",
            "wearable",
            "peripheral",
        ]
    )
)
CAMPAIGN = 6
CHANNELS = {
    1: "direct",
    2: "search engine",
    3: "website",
    CAMPAIGN: "campaign",
    7: "social network",
    8: "AI assistant",
}
# The most common ones. The others keep their code.
BROWSERS = {
    "CH": "Chrome",
    "CM": "Chrome Mobile",
    "CI": "Chrome Mobile iOS",
    "FF": "Firefox",
    "FM": "Firefox Mobile",
    "SF": "Safari",
    "MF": "Mobile Safari",
    "PS": "Microsoft Edge",
    "SB": "Samsung Browser",
    "OP": "Opera",
}
SYSTEMS = {
    "WIN": "Windows",
    "MAC": "Mac",
    "IOS": "iOS",
    "IPA": "iPadOS",
    "AND": "Android",
    "LIN": "GNU/Linux",
}
NUMBERS = ("value", "revenue")
FILTERS = ["country", "device", "page", "channel", "referrer", "browser", "os"]

# Above, a page is a value to filter on, and no longer an action with a name.
MANY_PAGES = 200
RECENT = "LIMIT 50000"


@dataclass(frozen=True)
class Kind:
    """Something that can count, and how SQL knows it and calls it."""

    label: str
    test: str
    event_name: str


@dataclass(frozen=True)
class Rows:
    """The rows of a website in one table: SQL texts."""

    table: Table
    clauses: list[str]
    kinds: dict[str, Kind]
    says: dict[str, str]

    def select(self, tables: Tables, counted: list[str], paths: dict[str, str]) -> str:
        """Those that count. Every table gives the same columns."""
        kinds = [kind for id, kind in self.kinds.items() if id in counted]
        names = " ".join(f"WHEN {one.test} THEN {one.event_name}" for one in kinds)
        columns = {
            "visit": self.table["idvisit"],
            "timestamp": self.table["server_time"],
            "event_name": tables.backend.cast_to_text(f"CASE {names} END"),
            **{path: self.says.get(name, "NULL") for name, path in paths.items()},
        }
        tests = " OR ".join(one.test for one in kinds)
        return tables.select(columns, *self.clauses, f"  AND ({tests})")


def find(tables: Tables, ask: Ask) -> Found:
    write, quoted = tables.backend, tables.quoted
    sites = _websites(tables)
    site = write.text(ask.one("website", "Which website?", sites)) if sites else "NULL"
    actions, goals = _actions(tables, site), _goals(tables, site)
    counted = _counted(tables, ask, [actions, goals])
    if "pages" in counted:
        pages = actions.kinds["pages"]
        name = _name_of_a_page(tables, ask, actions)
        actions.kinds["pages"] = replace(pages, event_name=name)

    visit = tables.table("log_visit", "v")
    known = _visitor(tables, visit)
    taken = {*actions.says, *goals.says, *known}
    known |= _dimensions(tables, site, "visit", visit, taken)
    of_site = f"WHERE {visit['idsite']} = {site}"
    newest = f"ORDER BY {visit['idvisit']} DESC {RECENT}"
    known = tables.written(known, f"FROM {visit}", of_site, newest)

    paths: dict[str, str] = {}
    for name in [*actions.says, *goals.says, *known]:
        paths[name] = column_for(name, {*CORE, "visit", *paths.values()})
    said = {name: path for name, path in paths.items() if name not in known}
    rows = "\nUNION ALL\n".join(
        one.select(tables, counted, said)
        for one in (actions, goals)
        if one.kinds.keys() & counted
    ).replace("\n", "\n  ")
    user = write.cast_to_text(visit.get("user_id", "NULL"))
    return Found(
        query=tables.select(
            {
                "user_id": f"COALESCE(NULLIF({user}, ''), {visit['idvisitor']})",
                **{
                    column: f"e.{quoted(column)}"
                    for column in ("timestamp", "event_name", *said.values())
                },
                **{paths[name]: value for name, value in known.items()},
            },
            f"FROM (\n  {rows}\n) AS e",
            f"JOIN {visit} ON {visit['idvisit']} = e.{quoted('visit')}",
        ),
        properties=[
            Property(name, "number" if name in NUMBERS else "string", path)
            for name, path in paths.items()
        ],
        filters=FILTERS,
        notes=[
            "Matomo knows a browser. Somebody with two devices is two people here, "
            "unless the site gives their User ID."
        ],
    )


def _websites(tables: Tables) -> list[Option]:
    """The websites, the most visited first."""
    site, row = tables.table("site", "s"), tables.table("log_link_visit_action", "a")
    text = tables.backend.cast_to_text
    events = dict(
        tables.rows(f"SELECT {text(row['idsite'])}, COUNT(*) FROM {row} GROUP BY 1")
    )
    names = tables.rows(f"SELECT {text(site['idsite'])}, {site['name']} FROM {site}")
    return [
        Option(value=id, label=name, detail=f"{events.get(id, 0):,} events")
        for id, name in sorted(names, key=lambda one: (-events.get(one[0], 0), one))
    ]


def _actions(tables: Tables, site: str) -> Rows:
    """The page views, the events, and what else somebody can do on a page."""
    write, text = tables.backend, tables.backend.text
    row = tables.table("log_link_visit_action", "a")
    address, title = _texts(tables)
    group, verb = tables.table("log_action", "c"), tables.table("log_action", "d")
    # An event can have no address, but always has a category.
    kind = f"COALESCE({group['type']}, {address['type']}, {title['type']})"
    event = write.string_concat(group["name"], text(": "), verb["name"])
    clauses = [
        f"FROM {row}",
        f"LEFT JOIN {address} ON {address['idaction']} = {row['idaction_url']}",
        f"LEFT JOIN {title} ON {title['idaction']} = {row['idaction_name']}",
        f"LEFT JOIN {group} ON {group['idaction']} = {row['idaction_event_category']}",
        f"LEFT JOIN {verb} ON {verb['idaction']} = {row['idaction_event_action']}",
        f"WHERE {row['idsite']} = {site}",
    ]
    says = {
        "page": _when(address, _path(address), PAGE, EVENT),
        "page_title": _when(title, title["name"], TITLE),
        "search": _when(title, title["name"], SEARCH),
        "link": _when(address, address["name"], OUTLINK, DOWNLOAD),
        "label": _when(title, title["name"], LABEL),
        "value": row["custom_float"],
    }
    says |= _dimensions(tables, site, "action", row, {*says})
    newest = f"ORDER BY {row['server_time']} DESC {RECENT}"
    return Rows(
        row,
        clauses,
        {
            "pages": Kind("Page views", f"{kind} IN ({PAGE}, {TITLE})", ""),
            "events": Kind("Events that the site sends", f"{kind} = {EVENT}", event),
            "searches": Kind(
                "Searches on the site", f"{kind} = {SEARCH}", text("site search")
            ),
            "downloads": Kind("Downloads", f"{kind} = {DOWNLOAD}", text("download")),
            "outlinks": Kind(
                "Links to other sites", f"{kind} = {OUTLINK}", text("outlink")
            ),
        },
        tables.written(says, *clauses, newest),
    )


def _goals(tables: Tables, site: str) -> Rows:
    """The goals that somebody reached. An order is the goal 0, and a cart is below."""
    text = tables.backend.text
    row, goal = tables.table("log_conversion", "g"), tables.table("goal", "l")
    clauses = [
        f"FROM {row}",
        f"LEFT JOIN {goal} ON {goal['idsite']} = {row['idsite']} "
        f"AND {goal['idgoal']} = {row['idgoal']}",
        f"WHERE {row['idsite']} = {site}",
    ]
    name = f"COALESCE({goal['name']}, {text('goal')})"
    newest = f"ORDER BY {row['server_time']} DESC {RECENT}"
    return Rows(
        row,
        clauses,
        {
            "goals": Kind("Goals", f"{row['idgoal']} > 0", name),
            "orders": Kind("Orders", f"{row['idgoal']} = 0", text("order")),
        },
        tables.written({"revenue": row["revenue"]}, *clauses, newest),
    )


def _counted(tables: Tables, ask: Ask, sources: list[Rows]) -> list[str]:
    options = []
    for one in sources:
        sums = [
            f"SUM(CASE WHEN {kind.test} THEN 1 ELSE 0 END)"
            for kind in one.kinds.values()
        ]
        counts = tables.rows("\n".join([f"SELECT {', '.join(sums)}", *one.clauses]))[0]
        options += [
            Option(value=id, label=kind.label, detail=f"{int(count):,}")
            for (id, kind), count in zip(one.kinds.items(), counts, strict=True)
            if count
        ]
    if not options:
        return ["pages"]
    everything = [option.value for option in options]
    return ask.several("counted", "What counts?", options, everything)


def _name_of_a_page(tables: Tables, ask: Ask, rows: Rows) -> str:
    """What a page view is called: SQL text."""
    address, title = _texts(tables)
    same = tables.backend.text("page view")
    clauses = " ".join([*rows.clauses, f"AND {rows.kinds['pages'].test}"])
    pages = tables.rows(
        f"SELECT {address['name']}, MIN({title['name']}), COUNT(*) {clauses} "
        f"AND {address['name']} IS NOT NULL GROUP BY 1 ORDER BY 3 DESC, 1 "
        f"LIMIT {MANY_PAGES + 1}"
    )
    if not pages:
        return f"COALESCE({title['name']}, {same})"
    # The first page of a site says little of the others.
    example, name, _ = next(
        (one for one in pages if one[0].partition("/")[2]), pages[0]
    )
    host, slash, path = example.partition("/")
    texts = {"path": f"NULLIF({_path(address)}, '')", "one": same}
    options = [
        Option(value="path", label="Its page", detail=slash + path),
        Option(value="one", label="The same name for all", detail="page view"),
    ]
    if name:
        texts["title"] = title["name"]
        options.insert(1, Option(value="title", label="Its title", detail=name))
    if any(not page.startswith(f"{host}/") for page, *_ in pages):
        texts["address"] = address["name"]
        options.insert(0, Option(value="address", label="Its address", detail=example))
    guess = "one" if len(pages) > MANY_PAGES else options[0].value
    chosen = texts[ask.one("pages", "What is a page view called?", options, guess)]
    if chosen == same:
        return same
    return f"COALESCE({chosen}, {address['name']}, {title['name']}, {same})"


def _texts(tables: Tables) -> tuple[Table, Table]:
    """What an action is about: an address, and a title, a search or a label."""
    return tables.table("log_action", "u"), tables.table("log_action", "n")


def _path(address: Table) -> str:
    """``shop.example/pricing`` is "/pricing" on its own site: SQL text."""
    return f"SUBSTRING({address['name']}, POSITION('/' IN {address['name']}))"


def _when(one: Table, value: str, *kinds: int) -> str:
    these = ", ".join(map(str, kinds))
    return f"CASE WHEN {one['type']} IN ({these}) THEN {value} END"


def _visitor(tables: Tables, visit: Table) -> dict[str, str]:
    """What is known of a visitor, with names in place of the codes."""
    write = tables.backend

    def read(column: str) -> str:
        return visit.get(column, "NULL")

    def named(column: str, names: dict) -> str:
        code = write.cast_to_text(read(column))
        cases = " ".join(
            f"WHEN {write.text(str(id))} THEN {write.text(name)}"
            for id, name in names.items()
        )
        return f"CASE {code} WHEN 'UNK' THEN NULL {cases} ELSE {code} END"

    is_campaign, source = f"{read('referer_type')} = {CAMPAIGN}", read("referer_name")
    return {
        "country": f"NULLIF(UPPER({read('location_country')}), 'XX')",
        "city": read("location_city"),
        "device": named("config_device_type", DEVICES),
        "browser": named("config_browser_name", BROWSERS),
        "os": named("config_os", SYSTEMS),
        "screen": read("config_resolution"),
        "language": read("location_browser_lang"),
        "channel": named("referer_type", CHANNELS),
        "referrer": f"CASE WHEN {is_campaign} THEN NULL ELSE {source} END",
        "utm_campaign": f"CASE WHEN {is_campaign} THEN {source} END",
    }


def _dimensions(
    tables: Tables, site: str, scope: str, row: Table, taken: set[str]
) -> dict[str, str]:
    """What the site says on top of that, under the names that people gave."""
    if "custom_dimensions" not in tables:
        return {}
    one = tables.table("custom_dimensions", "t")
    dimensions = tables.rows(
        f"SELECT {one['name']}, {one['index']} FROM {one} WHERE {one['idsite']} = {site} "
        f"AND {one['scope']} = '{scope}' AND {one['active']} = 1 ORDER BY 2"
    )
    return {
        name_for(name, taken, owner=scope): row[f"custom_dimension_{index}"]
        for name, index in dimensions
    }


TOOL = Tool(
    name="Matomo",
    needs={
        "log_link_visit_action": {
            "idsite",
            "idvisit",
            "server_time",
            "idaction_url",
            "idaction_name",
            "idaction_event_category",
            "idaction_event_action",
            "custom_float",
        },
        "log_visit": {"idvisit", "idsite", "idvisitor"},
        "log_action": {"idaction", "name", "type"},
        "log_conversion": {"idvisit", "idsite", "server_time", "idgoal", "revenue"},
        "goal": {"idsite", "idgoal", "name"},
        "site": {"idsite", "name"},
    },
    find=find,
    has_prefix=True,
)
