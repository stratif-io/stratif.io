"""``uv run seed``: fills your databases with a story of product analytics.

    uv run seed                                 an online store
    uv run seed --story netflix                 another story, see --list
    uv run seed --story netflix --settings "leave=0.1"
    uv run seed --users 1000 --days 30 --only duckdb

Every database enabled in connections.yaml gets a table ``stratifio_<story>``.
Other tables are never touched.
"""

from __future__ import annotations

import argparse
import os
import sys
import zlib
from collections.abc import Sequence

from pydantic import ValidationError

from services.event_simulator.connections_config import OWNED_PREFIX
from services.event_simulator.stories import DEFAULT_STORY, STORIES, load_scenario


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="seed", description="Fill your databases with a story of product analytics"
    )
    p.add_argument("--list", action="store_true", help="the stories")
    p.add_argument("--story", choices=list(STORIES), default=DEFAULT_STORY)
    p.add_argument(
        "--settings",
        default="",
        metavar="LINK",
        help="what to change in the story: the link of a page of apps/event-simulator",
    )
    p.add_argument("--users", type=int, help="new users in all, about 2,000 if unset")
    p.add_argument(
        "--days", type=int, help="days until yesterday, the whole story if unset"
    )
    p.add_argument("--seed", type=int, help="another number draws other people")
    p.add_argument("--only", help="a single database, e.g. duckdb or postgresql")
    return p


def table_name(story: str, settings: str) -> str:
    """Two scenarios never share a table, and the name fits in PostgreSQL."""
    name = f"{OWNED_PREFIX}{story}"
    return f"{name}_{zlib.crc32(settings.encode()):08x}" if settings else name


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    if args.list:
        for name, story in STORIES.items():
            print(f"{name:14} {story['tagline']}")
        return 0

    try:
        load_scenario(args.story, args.settings)
    except ValidationError as exc:
        print(f"error: --settings: {exc}", file=sys.stderr)
        return 2

    # The seeders are separate modules, configured through the environment.
    given = {
        "SEED_STORY": args.story,
        "SEED_SETTINGS": args.settings,
        "SEED_USERS": args.users,
        "SEED_DAYS": args.days,
        "SEED_RANDOM_SEED": args.seed,
        "STRATIFIO_SEED_TABLE_NAME": table_name(args.story, args.settings),
    }
    os.environ.update({k: str(v) for k, v in given.items() if v is not None})

    from services.event_simulator.bootstrap_all_connections import bootstrap

    return 1 if bootstrap(only=args.only) else 0


if __name__ == "__main__":
    raise SystemExit(main())
