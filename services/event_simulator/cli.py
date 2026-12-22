"""Seeder CLI.

Usage:
    uv run seed                              # default preset or SEED_PRESET
    uv run seed --preset casual_game_addictive
    uv run seed --preset retail_declining --growth flat --scale tiny
    uv run seed --list                       # print available presets
    uv run seed --describe retail_declining  # print resolved config
    uv run seed --seed 42                    # reproducible run
    uv run seed --audience "<link>"          # users of a page of apps/event-simulator

Without --list or --describe, seeds every backend enabled in connections.yaml.
Data goes to a table named ``stratifio_<preset>...``; other tables are never touched.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import zlib
from collections.abc import Sequence
from pathlib import Path

from pydantic import ValidationError

from services.event_simulator.connections_config import OWNED_PREFIX
from services.event_simulator.simulator.config import ScaleConfig
from services.event_simulator.simulator.preset import (
    DEFAULT_PRESET,
    PresetNotFoundError,
    list_presets,
    resolve_config,
)

DEFAULT_SCALE = "small"

_AXIS_NAMES: tuple[str, ...] = (
    "growth",
    "stickiness",
    "engagement_depth",
    "monetization",
    "virality",
    "scale",
    "geography",
    "noise",
)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="seed", description="stratif.io parametrized seeder"
    )
    # --preset and --describe both pick which preset to load; forbid passing
    # both to avoid the footgun where --preset is silently ignored.
    preset_group = p.add_mutually_exclusive_group()
    preset_group.add_argument(
        "--preset", type=str, default=None, help="Named preset or path"
    )
    preset_group.add_argument(
        "--describe", type=str, default=None, help="Print resolved config"
    )
    p.add_argument("--list", action="store_true", help="List available presets")
    p.add_argument(
        "--seed", type=int, default=None, help="Random seed (reproducibility)"
    )
    p.add_argument(
        "--only",
        type=str,
        default=None,
        help="Seed only this backend (e.g. duckdb, sqlite, postgresql, clickhouse, snowflake, databricks)",
    )

    p.add_argument(
        "--audience",
        type=str,
        default=None,
        help="Settings, or link, of the active users page: replaces growth, "
        "stickiness, virality, and the number of users",
    )

    # Axis overrides — one flag per axis name. Only the values provided are applied.
    for axis in _AXIS_NAMES:
        p.add_argument(
            f"--{axis}", type=str, default=None, help=f"Override axis {axis!r}"
        )

    return p


def _axis_overrides_from_args(args: argparse.Namespace) -> dict:
    return {
        name: value
        for name in _AXIS_NAMES
        if (value := getattr(args, name)) is not None
    }


_IDENT_RE = re.compile(r"[^a-zA-Z0-9_]+")


def _derived_table_name(
    preset_name: str,
    axis_overrides: dict[str, str],
    random_seed: int | None,
    audience: str | None = None,
) -> str:
    """``stratifio_<preset>[_<axis>_<value>]*[_audience_<hash>][_seed<N>]`` as a SQL identifier."""
    parts: list[str] = [f"{OWNED_PREFIX}{Path(preset_name).stem}"]
    for name in sorted(axis_overrides):
        parts.append(f"{name}_{axis_overrides[name]}")
    if audience is not None:
        # Its settings written in full would not fit in 63 characters.
        parts.append(f"audience_{zlib.crc32(audience.encode()):08x}")
    if random_seed is not None:
        parts.append(f"seed{random_seed}")
    raw = "_".join(parts)
    return _IDENT_RE.sub("_", raw)


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    if args.list:
        for name in list_presets():
            print(name)
        return 0

    try:
        cfg = resolve_config(
            preset_name=args.describe or args.preset,
            axis_overrides=_axis_overrides_from_args(args),
            audience=args.audience,
        )
    except PresetNotFoundError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    except ValidationError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    if args.seed is not None:
        cfg = cfg.model_copy(update={"random_seed": args.seed})

    if args.describe:
        print(json.dumps(cfg.model_dump(mode="json"), indent=2, default=str))
        return 0

    # The seeders are separate modules configured through the environment.
    preset = args.preset or os.environ.get("SEED_PRESET") or DEFAULT_PRESET
    axis_overrides = _axis_overrides_from_args(args)
    os.environ["SEED_PRESET"] = preset
    for axis, value in axis_overrides.items():
        os.environ[f"SEED_OVERRIDE_{axis.upper()}"] = value
    if args.audience:
        os.environ["SEED_AUDIENCE"] = args.audience
    if args.seed is not None:
        os.environ["SEED_RANDOM_SEED"] = str(args.seed)

    # Presets describe real companies (up to 3.5 billion users): fine for a
    # preview, impossible to generate. A real seed always uses a named scale.
    scale = ScaleConfig.from_named(args.scale or DEFAULT_SCALE)
    if args.scale or "SEED_USERS" not in os.environ:
        os.environ["SEED_USERS"] = str(scale.total_users)
    if args.scale or "SEED_DAYS" not in os.environ:
        os.environ["SEED_DAYS"] = str(scale.window_days)

    os.environ["STRATIFIO_SEED_TABLE_NAME"] = _derived_table_name(
        preset, axis_overrides, args.seed, args.audience
    )

    from services.event_simulator.bootstrap_all_connections import bootstrap

    return 1 if bootstrap(only=args.only) else 0


if __name__ == "__main__":
    raise SystemExit(main())
