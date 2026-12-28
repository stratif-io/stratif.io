"""Where new people come from, and how many of each place do what matters."""

import re

from services.analytics.analyses.analysis import Analysis, Answer, Column, People
from services.analytics.analyses.asked import EVENT_NAME, Asked
from services.analytics.analyses.chance import CHANCE, strength
from services.analytics.analyses.words import (
    Event,
    Property,
    counted,
    did,
    named,
    people,
    percent,
    verb,
)

MOST = 50  # places in the answer
ENOUGH = 0.05, 20  # of the new people, and how many at least, to compare a place
REFERRER = re.compile("referr?(er|ing)", re.IGNORECASE)  # "initial_referring_domain"


def steps(asked: Asked) -> str:
    """A person comes from where they were seen first, even if they come back later."""
    return f"""
        arrivals AS (
            SELECT
                user_id,
                MIN(timestamp) AS arrival,
                MAX(
                    CASE WHEN {asked.did("event")} AND {asked.in_period} THEN 1 ELSE 0 END
                ) AS did
            FROM {asked.events}
            WHERE {asked.fits}
            GROUP BY user_id
        ),
        seen AS (
            SELECT user_id, timestamp, {asked.property_of("by")} AS origin
            FROM {asked.events}
            WHERE {asked.fits} AND {asked.in_period}
        ),
        new_people AS (
            SELECT
                arrivals.user_id AS user_id,
                MIN(origin) AS place,
                MAX(did) AS did_it
            FROM arrivals
            JOIN seen ON seen.user_id = arrivals.user_id AND timestamp = arrival
            GROUP BY arrivals.user_id
        )
    """


def sql(asked: Asked) -> str:
    return f"""
        SELECT
            place,
            COUNT(*) AS people,
            SUM(did_it) AS reached,
            COUNT(*) OVER () AS places,
            SUM(COUNT(*)) OVER () AS all_people,
            SUM(SUM(did_it)) OVER () AS all_reached
        FROM new_people
        GROUP BY place
        ORDER BY people DESC, CASE WHEN place IS NULL THEN 1 ELSE 0 END, place
        LIMIT {MOST}
    """


def new_people(asked: Asked, place: str | None) -> str:
    is_there = f"place = {asked.value(place)}" if place else "place IS NULL"
    return f"SELECT user_id FROM new_people WHERE {is_there}"


def who_reached(asked: Asked, place: str | None) -> str:
    return f"{new_people(asked, place)} AND did_it = 1"


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    event, by = asked.words["event"], (asked.words["by"] or "").replace("_", " ")
    come, came, those, said = "come from", "came from", "Those from", str
    if asked.words["by"] == EVENT_NAME:
        by, come, came = "event", "start with", "started with"
        those, said = "Those who start with", named
    places = [(place, int(count), int(reached)) for place, count, reached, *_ in rows]
    number, everybody, all_reached = map(int, rows[0][3:])

    first, count, _ = places[0]
    share = percent(count, everybody)
    title = (
        f"{share} of new people {come} {said(first)}"
        if first
        else f"{share} of new people come with no {by}"
    )
    then = f"{people(all_reached)} of {everybody:,} then {did(event)}"
    detail = f"{then}: {percent(all_reached, everybody)}."
    if best := _best(places, everybody, all_reached):
        rate = percent(best[2], best[1])
        most = f"{those} {said(best[0])} {verb(event, 'do')} it the most"
        detail += f" {most}: {rate}."
    if not first and REFERRER.search(by):
        title = f"{share} of new people come from an unknown place"
        detail = (
            "It can be a typed address, a bookmark, a link in an app or an email, "
            f"or a robot. {detail}"
        )
    if number == 1 and first:
        # 100% says nothing: this can be the condition of the question itself.
        title = f"{counted(count, 'new person', 'new people')} {came} {said(first)}"
    if number == 1 and not first:
        title = f"The first event of new people has no {by}"
        detail = "This is where the answer is read: choose a property that it has."

    if others := number - len(places):
        rest = everybody - sum(count for _, count, _ in places)
        rest_reached = all_reached - sum(reached for *_, reached in places)
        places.append((counted(others, "other"), rest, rest_reached))
    return Answer(
        title=title,
        detail=detail,
        columns=[
            Column(by, "text"),
            Column("New people"),
            Column("Then did it"),
            Column("Share", "percent"),
        ],
        rows=[
            [place, count, reached, reached / count] for place, count, reached in places
        ],
        has_rest=others > 0,
    )


def _best(
    places: list[tuple[str | None, int, int]], everybody: int, all_reached: int
) -> tuple[str, int, int] | None:
    """The place whose people do it the most, if it is no chance and brings enough."""
    share, least = ENOUGH
    better = [
        (place, count, reached)
        for place, count, reached in places
        if place
        and count >= max(share * everybody, least)
        and strength(count, reached, everybody, all_reached) > CHANCE
    ]
    return max(better, key=lambda one: one[2] / one[1], default=None)


ANALYSIS = Analysis(
    section="Audience",
    name="Sources",
    question="Where do new people come from, by {by}, and how many then do {event}",
    words={
        "by": Property(categories=("marketing", "geography", "device")),
        "event": Event(),
    },
    steps=steps,
    sql=sql,
    answer=answer,
    people={
        "New people": People("first came {row}", new_people, needs=("by",)),
        "Then did it": People("first came {row} and then did {event}", who_reached),
    },
    figure="ranks",
    icon="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0zM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
)
