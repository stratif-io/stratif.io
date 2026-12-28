"""Umami: one row per page view or event, in ``website_event``.

PostgreSQL has the visitors in ``session``. ClickHouse has no such table: what is known
of a visitor is on each event. Read in the code of Umami 3.5.
"""

from services.analytics.discovery.ask import Ask, Option
from services.analytics.discovery.found import Found, Property, column_for, name_for
from services.analytics.discovery.tables import Table, Tables
from services.analytics.discovery.tool import Tool

# The kinds of rows. 3 and 4 are its short links and its pixels, 5 the speed of a page.
PAGE_VIEW, EVENT = 1, 2
# The kinds of data an event can say.
NUMBER, BOOLEAN = 2, 3

COLUMNS = {
    "page": "url_path",
    "page_title": "page_title",
    "hostname": "hostname",
    "referrer": "referrer_domain",
    "country": "country",
    "device": "device",
    "browser": "browser",
    "os": "os",
    "screen": "screen",
    "language": "language",
    "utm_source": "utm_source",
    "utm_medium": "utm_medium",
    "utm_campaign": "utm_campaign",
    "utm_content": "utm_content",
    "utm_term": "utm_term",
    "tag": "tag",
}
FILTERS = ["country", "device", "hostname", "page", "referrer", "browser", "os"]

# Above, a page is a value to filter on, and no longer an action with a name.
MANY_PAGES = 200
MANY_DATA = 40
RECENT = "LIMIT 50000"


def find(tables: Tables, ask: Ask) -> Found:
    write = tables.backend
    event = tables.table("website_event", "e")
    visitor = tables.table("session", "s") if "session" in tables else event

    sites = _websites(tables, event)
    site = write.text(ask.one("website", "Which website?", sites)) if sites else "NULL"
    of_site = f"{event['website_id']} = {site}"

    notes: list[str] = []
    hosts = _hosts(tables, event, of_site)
    if len(hosts) > 1:
        notes.append(
            f"The pages are on {_listed(hosts)}. "
            "Add a filter on the hostname to see only one of them. "
            "Going from one to the other does not count as a referrer."
        )
    counted = _counted(tables, event, of_site, ask, notes)
    page = _name_of_a_page(tables, event, of_site, ask, hosts)

    joins = [f"FROM {event}"]
    if visitor is not event:
        same = f"{visitor['session_id']} = {event['session_id']}"
        joins.append(f"LEFT JOIN {visitor} ON {same}")

    person = write.cast_to_text(event["session_id"])
    if "distinct_id" in visitor:
        person = f"COALESCE(NULLIF({visitor['distinct_id']}, ''), {person})"
    if not _are_known(tables, visitor):
        notes.append(
            "Umami gives everybody a new identity each month, unless the site calls "
            "umami.identify(). So nobody can be seen coming back a month later."
        )

    values = {
        name: (event if column in event else visitor)[column]
        for name, column in COLUMNS.items()
        if column in event or column in visitor
    }
    if "referrer" in values:
        values["referrer"] = _from_elsewhere(tables, event, hosts)
    newest = f"ORDER BY {event['created_at']} DESC {RECENT}"
    said = tables.written(values, *joins, f"WHERE {of_site}", newest)
    properties = [Property(name, "string", name) for name in said]

    columns = {
        "user_id": person,
        "timestamp": event["created_at"],
        "event_name": (
            f"CASE WHEN {event['event_type']} = {PAGE_VIEW} THEN {page} "
            f"ELSE {event['event_name']} END"
        ),
        **said,
    }
    if "event_data" in tables:
        data, join = _data(tables, event, site, set(columns))
        properties += data
        columns |= {one.path: f"d.{tables.quoted(one.path)}" for one in data}
        joins += join
    return Found(
        query=tables.select(columns, *joins, f"WHERE {of_site}\n  AND {counted}"),
        properties=properties,
        filters=FILTERS,
        notes=notes,
    )


def _websites(tables: Tables, event: Table) -> list[Option]:
    """The websites, the most visited first. Those without an event come only alone."""
    as_text = tables.backend.cast_to_text
    host = event.get("hostname", "''")
    events: dict[str, int] = {}
    names: dict[str, str] = {}
    for site, name, count in tables.rows(
        f"SELECT {as_text(event['website_id'])}, {host}, COUNT(*) FROM {event} "
        "GROUP BY 1, 2 ORDER BY 3 DESC"
    ):
        events[site] = events.get(site, 0) + count
        names.setdefault(site, name or site)
    if "website" in tables:
        website = tables.table("website", "w")
        names |= dict(
            tables.rows(
                f"SELECT {as_text(website['website_id'])}, {website['name']} "
                f"FROM {website}"
            )
        )
    return [
        Option(value=site, label=names[site], detail=f"{events.get(site, 0):,} events")
        for site in sorted(events or names, key=lambda site: -events.get(site, 0))
    ]


def _hosts(tables: Tables, event: Table, of_site: str) -> dict[str, float]:
    """Where the pages are, the most visited first: ``{"docs.shop.example": 0.4}``."""
    if "hostname" not in event:
        return {}
    host = event["hostname"]
    # Umami did not always keep it. An old page is not on another site.
    rows = tables.rows(
        f"SELECT {host}, COUNT(*) FROM {event} WHERE {of_site} "
        f"AND {event['event_type']} = {PAGE_VIEW} AND NULLIF({host}, '') IS NOT NULL "
        "GROUP BY 1 ORDER BY 2 DESC, 1"
    )
    pages = sum(count for _, count in rows)
    # A single visit from a copy of the site does not make another site.
    return {host: count / pages for host, count in rows if count * 100 >= pages}


def _from_elsewhere(tables: Tables, event: Table, hosts: dict[str, float]) -> str:
    """Where people come from. Umami also leaves out the site itself: they were there."""
    referrer = event["referrer_domain"]
    if not hosts:
        return referrer
    own = ", ".join(tables.backend.text(host) for host in hosts)
    is_own = f"{referrer} = {event['hostname']} OR {referrer} IN ({own})"
    return f"CASE WHEN {is_own} THEN '' ELSE {referrer} END"


def _listed(hosts: dict[str, float]) -> str:
    """The first three: some sites have one address for each of their clients."""
    names = [f"{host} ({share:.0%})" for host, share in hosts.items()]
    if len(names) > 3:
        names = [*names[:3], "others"]
    return f"{', '.join(names[:-1])} and {names[-1]}"


def _counted(
    tables: Tables, event: Table, of_site: str, ask: Ask, notes: list[str]
) -> str:
    """The rows that count: SQL condition."""
    kind, name = event["event_type"], event["event_name"]
    is_kind = {
        "pages": f"{kind} = {PAGE_VIEW}",
        "events": f"{kind} = {EVENT} AND {name} NOT LIKE '/%'",
        # Some sites also send an event for each page, with the path of the page.
        "repeats": f"{kind} = {EVENT} AND {name} LIKE '/%'",
    }
    sums = ", ".join(
        f"SUM(CASE WHEN {test} THEN 1 ELSE 0 END)" for test in is_kind.values()
    )
    rows = tables.rows(f"SELECT {sums} FROM {event} WHERE {of_site}")[0]
    counts = {name: int(count or 0) for name, count in zip(is_kind, rows, strict=True)}
    labels = {
        "pages": "Page views",
        "events": "Events that the site sends",
        "repeats": "Events that are named after a page",
    }
    options = [
        Option(value=name, label=labels[name], detail=f"{count:,}")
        for name, count in counts.items()
        if count
    ]
    if not options:
        return f"{kind} IN ({PAGE_VIEW}, {EVENT})"
    are_repeats = 0 < counts["repeats"] <= counts["pages"]
    guess = [one.value for one in options if one.value != "repeats" or not are_repeats]
    chosen = ask.several("counted", "What counts?", options, guess)
    if are_repeats and "repeats" not in chosen:
        notes.append(
            f"{counts['repeats']:,} events only have the path of a page for a name: "
            "the site sends them on top of its page views. They are left out, or these "
            "pages would count twice."
        )
    if len(chosen) == len(options):
        return f"{kind} IN ({PAGE_VIEW}, {EVENT})"
    return "(" + " OR ".join(is_kind[name] for name in chosen) + ")"


def _name_of_a_page(
    tables: Tables, event: Table, of_site: str, ask: Ask, hosts: dict[str, float]
) -> str:
    """What a page view is called: SQL text."""
    path = event["url_path"]
    page_views = f"FROM {event} WHERE {of_site} AND {event['event_type']} = {PAGE_VIEW}"
    pages = tables.rows(
        f"SELECT {path}, COUNT(*) {page_views} GROUP BY 1 ORDER BY 2 DESC, 1"
    )
    if not pages:
        return path
    example = next((page for page, _ in pages if page != "/"), "/")
    names = {"path": path, "one": tables.backend.text("page view")}
    options = [
        Option(value="path", label="Its page", detail=example),
        Option(value="one", label="The same name for all", detail="page view"),
    ]
    if len(hosts) > 1:
        host = f"COALESCE({event['hostname']}, '')"
        names["address"] = tables.backend.string_concat(host, path)
        address = next(iter(hosts)) + example
        options.insert(0, Option(value="address", label="Its address", detail=address))
    guess = "one" if len(pages) > MANY_PAGES else options[0].value
    return names[ask.one("pages", "What is a page view called?", options, guess)]


def _are_known(tables: Tables, visitor: Table) -> bool:
    """Whether the site says who its visitors are, for most of them."""
    if "distinct_id" not in visitor:
        return False
    known, everybody = tables.rows(
        f"SELECT COUNT(NULLIF({visitor['distinct_id']}, '')), COUNT(*) FROM {visitor}"
    )[0]
    return 2 * known > everybody


def _data(
    tables: Tables, event: Table, site: str, taken: set[str]
) -> tuple[list[Property], list[str]]:
    """What the events say on top of that, and the join that reads it."""
    write = tables.backend
    data = tables.table("event_data", "d")
    of_site = f"WHERE {data['website_id']} = {site}"
    keys = tables.rows(
        f"SELECT {data['data_key']}, MIN({data['data_type']}), COUNT(*) FROM {data} "
        f"{of_site} GROUP BY 1 ORDER BY 3 DESC, 1 LIMIT {MANY_DATA}"
    )
    link = data["website_event_id" if "website_event_id" in data else "event_id"]
    properties, columns = [], {"event_id": link}
    for key, kind, _ in keys:
        path = column_for(key, taken | set(columns))
        name = name_for(key, taken | {one.name for one in properties})
        value = data["number_value" if kind == NUMBER else "string_value"]
        columns[path] = (
            f"MAX(CASE WHEN {data['data_key']} = {write.text(key)} THEN {value} END)"
        )
        types = {NUMBER: "number", BOOLEAN: "boolean"}
        properties.append(Property(name, types.get(kind, "string"), path))
    if not properties:
        return [], []
    rows = tables.select(columns, f"FROM {data}", of_site, f"GROUP BY {link}")
    lines = rows.replace("\n", "\n  ")
    same = f"d.{tables.quoted('event_id')} = {event['event_id']}"
    return properties, [f"LEFT JOIN (\n  {lines}\n) AS d ON {same}"]


TOOL = Tool(
    name="Umami",
    needs={
        "website_event": {
            "event_id",
            "website_id",
            "session_id",
            "url_path",
            "event_type",
            "event_name",
            "created_at",
        }
    },
    find=find,
)
