"""Base seeder — shared data-generation logic and configuration.

All constants and generation helpers live here; dialect-specific
write methods (``_create_events_table``, ``_insert_events``, ``seed``)
are implemented by ``DuckDBSeeder`` and ``SQLiteSeeder``.
"""

from __future__ import annotations

import random
from abc import ABC, abstractmethod
from collections.abc import Callable, Iterator
from datetime import date, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from services.event_simulator.simulator.config import SimulationConfig

from pydantic_settings import BaseSettings, SettingsConfigDict

from services.event_simulator.connections_config import OWNED_PREFIX

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------


class SeedConfig(BaseSettings):
    """Seeding-only settings: SEED_USERS and SEED_DAYS, no STRATIFIO_ prefix."""

    seed_users: int | None = None
    seed_days: int | None = None

    model_config = SettingsConfigDict(
        env_prefix="",
        env_file=str(Path(__file__).parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

FUNNEL_PATH = ["Home", "Search", "ProductView", "AddToCart", "Purchase"]


COUNTRIES: dict[str, Any] = {
    "US": {
        "timezone": "America/New_York",
        "weight": 0.35,
        "cities": [
            "New York",
            "Los Angeles",
            "Chicago",
            "Houston",
            "Phoenix",
            "Philadelphia",
            "San Antonio",
            "San Diego",
            "Dallas",
            "San Jose",
        ],
        "currency": "USD",
    },
    "UK": {
        "timezone": "Europe/London",
        "weight": 0.12,
        "cities": [
            "London",
            "Birmingham",
            "Manchester",
            "Leeds",
            "Glasgow",
            "Liverpool",
            "Bristol",
            "Sheffield",
            "Edinburgh",
            "Nottingham",
        ],
        "currency": "GBP",
    },
    "DE": {
        "timezone": "Europe/Berlin",
        "weight": 0.10,
        "cities": [
            "Berlin",
            "Hamburg",
            "Munich",
            "Cologne",
            "Frankfurt",
            "Stuttgart",
            "Dusseldorf",
            "Dortmund",
            "Essen",
            "Leipzig",
        ],
        "currency": "EUR",
    },
    "FR": {
        "timezone": "Europe/Paris",
        "weight": 0.08,
        "cities": [
            "Paris",
            "Marseille",
            "Lyon",
            "Toulouse",
            "Nice",
            "Nantes",
            "Strasbourg",
            "Montpellier",
            "Bordeaux",
            "Lille",
        ],
        "currency": "EUR",
    },
    "JP": {
        "timezone": "Asia/Tokyo",
        "weight": 0.10,
        "cities": [
            "Tokyo",
            "Yokohama",
            "Osaka",
            "Nagoya",
            "Sapporo",
            "Fukuoka",
            "Kobe",
            "Kyoto",
            "Kawasaki",
            "Saitama",
        ],
        "currency": "JPY",
    },
    "BR": {
        "timezone": "America/Sao_Paulo",
        "weight": 0.08,
        "cities": [
            "Sao Paulo",
            "Rio de Janeiro",
            "Brasilia",
            "Salvador",
            "Fortaleza",
            "Belo Horizonte",
            "Manaus",
            "Curitiba",
            "Recife",
            "Porto Alegre",
        ],
        "currency": "BRL",
    },
    "IN": {
        "timezone": "Asia/Kolkata",
        "weight": 0.12,
        "cities": [
            "Mumbai",
            "Delhi",
            "Bangalore",
            "Hyderabad",
            "Chennai",
            "Kolkata",
            "Ahmedabad",
            "Pune",
            "Surat",
            "Jaipur",
        ],
        "currency": "INR",
    },
    "AU": {
        "timezone": "Australia/Sydney",
        "weight": 0.05,
        "cities": [
            "Sydney",
            "Melbourne",
            "Brisbane",
            "Perth",
            "Adelaide",
            "Gold Coast",
            "Canberra",
            "Newcastle",
            "Wollongong",
            "Hobart",
        ],
        "currency": "AUD",
    },
}


# What people hold: the share of them, the device, its system, its screen, and the
# browsers that run there.
DEVICES = [
    (
        0.30,
        ("Desktop", "Windows", "1920x1080"),
        [("Chrome", 0.66), ("Edge", 0.24), ("Firefox", 0.10)],
    ),
    (
        0.18,
        ("Desktop", "macOS", "1512x982"),
        [("Chrome", 0.55), ("Safari", 0.38), ("Firefox", 0.07)],
    ),
    (
        0.24,
        ("Mobile", "Android", "412x915"),
        [("Chrome", 0.84), ("Samsung Internet", 0.16)],
    ),
    (0.20, ("Mobile", "iOS", "393x852"), [("Safari", 0.82), ("Chrome", 0.18)]),
    (0.06, ("Tablet", "iPadOS", "820x1180"), [("Safari", 0.88), ("Chrome", 0.12)]),
    (0.02, ("Tablet", "Android", "800x1280"), [("Chrome", 1.0)]),
]


REFERRERS = [
    ("google", 0.35),
    ("direct", 0.25),
    ("facebook", 0.15),
    ("instagram", 0.08),
    ("email", 0.07),
    ("twitter", 0.04),
    ("linkedin", 0.03),
    ("bing", 0.02),
    ("duckduckgo", 0.01),
]

COUNTRY_TO_SERVER_REGION: dict[str, str] = {
    "US": "us",
    "BR": "us",
    "UK": "eu",
    "DE": "eu",
    "FR": "eu",
    "JP": "asia",
    "IN": "asia",
    "AU": "asia",
}


COUNTRY_TRAITS: dict[str, Any] = {
    "US": {
        "first_names": [
            "James",
            "John",
            "Robert",
            "Michael",
            "William",
            "David",
            "Richard",
            "Joseph",
            "Thomas",
            "Charles",
            "Mary",
            "Patricia",
            "Jennifer",
            "Linda",
            "Barbara",
            "Elizabeth",
            "Susan",
            "Jessica",
            "Sarah",
            "Karen",
        ],
        "last_names": [
            "Smith",
            "Johnson",
            "Williams",
            "Brown",
            "Jones",
            "Garcia",
            "Miller",
            "Davis",
            "Wilson",
            "Anderson",
            "Taylor",
            "Thomas",
            "Jackson",
            "White",
            "Harris",
            "Martin",
            "Thompson",
            "Young",
            "Robinson",
            "Lewis",
        ],
        "phone_format": "+1-{area}-{mid}-XXXX",
        "phone_area_codes": [
            "212",
            "310",
            "312",
            "713",
            "602",
            "215",
            "210",
            "619",
            "214",
            "408",
        ],
        "phone_mid_range": (100, 999),
    },
    "UK": {
        "first_names": [
            "Oliver",
            "Jack",
            "Harry",
            "George",
            "Noah",
            "Charlie",
            "Jacob",
            "Alfie",
            "Freddie",
            "Oscar",
            "Olivia",
            "Amelia",
            "Isla",
            "Ava",
            "Mia",
            "Isabella",
            "Sophia",
            "Grace",
            "Lily",
            "Emily",
        ],
        "last_names": [
            "Smith",
            "Jones",
            "Williams",
            "Taylor",
            "Brown",
            "Davies",
            "Evans",
            "Wilson",
            "Thomas",
            "Roberts",
            "Johnson",
            "Lewis",
            "Walker",
            "Robinson",
            "Wood",
            "Thompson",
            "White",
            "Watson",
            "Jackson",
            "Wright",
        ],
        "phone_format": "+44-7{mid}-XXX-XXX",
        "phone_area_codes": None,
        "phone_mid_range": (100, 999),
    },
    "DE": {
        "first_names": [
            "Luca",
            "Leon",
            "Finn",
            "Jonas",
            "Luis",
            "Max",
            "Felix",
            "Paul",
            "Ben",
            "Elias",
            "Emma",
            "Mia",
            "Hannah",
            "Sofia",
            "Anna",
            "Lena",
            "Laura",
            "Julia",
            "Sarah",
            "Lea",
        ],
        "last_names": [
            "Müller",
            "Schmidt",
            "Schneider",
            "Fischer",
            "Weber",
            "Meyer",
            "Wagner",
            "Becker",
            "Schulz",
            "Hoffmann",
            "Schäfer",
            "Koch",
            "Bauer",
            "Richter",
            "Klein",
            "Wolf",
            "Schröder",
            "Neumann",
            "Schwarz",
            "Zimmermann",
        ],
        "phone_format": "+49-{area}-XXXXXXX",
        "phone_area_codes": [
            "30",
            "40",
            "89",
            "221",
            "69",
            "711",
            "211",
            "231",
            "201",
            "341",
        ],
        "phone_mid_range": None,
    },
    "FR": {
        "first_names": [
            "Gabriel",
            "Léo",
            "Raphaël",
            "Louis",
            "Lucas",
            "Arthur",
            "Hugo",
            "Adam",
            "Liam",
            "Jules",
            "Emma",
            "Jade",
            "Louise",
            "Alice",
            "Chloé",
            "Inès",
            "Léa",
            "Manon",
            "Camille",
            "Zoé",
        ],
        "last_names": [
            "Martin",
            "Bernard",
            "Dubois",
            "Thomas",
            "Robert",
            "Richard",
            "Petit",
            "Durand",
            "Leroy",
            "Moreau",
            "Simon",
            "Laurent",
            "Lefebvre",
            "Michel",
            "Garcia",
            "David",
            "Bertrand",
            "Roux",
            "Vincent",
            "Fournier",
        ],
        "phone_format": "+33-6{mid}-XX-XX-XX",
        "phone_area_codes": None,
        "phone_mid_range": (10, 99),
    },
    "JP": {
        "first_names": [
            "Haruto",
            "Yuto",
            "Sota",
            "Yuki",
            "Hayato",
            "Haruki",
            "Ryusei",
            "Kento",
            "Shota",
            "Daiki",
            "Yui",
            "Aoi",
            "Hina",
            "Rin",
            "Saki",
            "Miyu",
            "Nanami",
            "Sakura",
            "Haruka",
            "Mana",
        ],
        "last_names": [
            "Sato",
            "Suzuki",
            "Takahashi",
            "Tanaka",
            "Watanabe",
            "Ito",
            "Yamamoto",
            "Nakamura",
            "Kobayashi",
            "Kato",
            "Yoshida",
            "Yamada",
            "Sasaki",
            "Yamaguchi",
            "Matsumoto",
            "Inoue",
            "Kimura",
            "Hayashi",
            "Shimizu",
            "Yamazaki",
        ],
        "phone_format": "+81-{area}-XXXX-XXXX",
        "phone_area_codes": ["3", "45", "6", "52", "11", "92", "78", "75", "44", "48"],
        "phone_mid_range": None,
    },
    "BR": {
        "first_names": [
            "Miguel",
            "Arthur",
            "Heitor",
            "Bernardo",
            "Davi",
            "Lorenzo",
            "Théo",
            "Pedro",
            "Gabriel",
            "Lucas",
            "Alice",
            "Sophia",
            "Helena",
            "Valentina",
            "Laura",
            "Isabella",
            "Manuela",
            "Julia",
            "Heloísa",
            "Luisa",
        ],
        "last_names": [
            "Silva",
            "Santos",
            "Oliveira",
            "Souza",
            "Rodrigues",
            "Ferreira",
            "Alves",
            "Pereira",
            "Lima",
            "Gomes",
            "Costa",
            "Ribeiro",
            "Martins",
            "Carvalho",
            "Almeida",
            "Lopes",
            "Sousa",
            "Fernandes",
            "Vieira",
            "Barbosa",
        ],
        "phone_format": "+55-{area}-9XXXX-XXXX",
        "phone_area_codes": [
            "11",
            "21",
            "61",
            "71",
            "85",
            "31",
            "92",
            "41",
            "81",
            "51",
        ],
        "phone_mid_range": None,
    },
    "IN": {
        "first_names": [
            "Aarav",
            "Vivaan",
            "Aditya",
            "Vihaan",
            "Arjun",
            "Sai",
            "Reyansh",
            "Ayaan",
            "Krishna",
            "Ishaan",
            "Diya",
            "Ananya",
            "Pari",
            "Anika",
            "Aadhya",
            "Aarohi",
            "Myra",
            "Sara",
            "Fatima",
            "Kiara",
        ],
        "last_names": [
            "Sharma",
            "Verma",
            "Patel",
            "Singh",
            "Kumar",
            "Gupta",
            "Shah",
            "Mehta",
            "Joshi",
            "Yadav",
            "Mishra",
            "Nair",
            "Iyer",
            "Reddy",
            "Bose",
            "Chatterjee",
            "Das",
            "Mukherjee",
            "Pillai",
            "Menon",
        ],
        "phone_format": "+91-{area}-XXXX-XXXX",
        "phone_area_codes": [
            "22",
            "11",
            "80",
            "40",
            "44",
            "33",
            "79",
            "20",
            "261",
            "141",
        ],
        "phone_mid_range": None,
    },
    "AU": {
        "first_names": [
            "Oliver",
            "William",
            "Jack",
            "Noah",
            "Thomas",
            "Liam",
            "Ethan",
            "James",
            "Lucas",
            "Cooper",
            "Charlotte",
            "Olivia",
            "Amelia",
            "Isla",
            "Mia",
            "Ava",
            "Grace",
            "Lily",
            "Sophie",
            "Chloe",
        ],
        "last_names": [
            "Smith",
            "Jones",
            "Williams",
            "Brown",
            "Wilson",
            "Taylor",
            "Johnson",
            "White",
            "Martin",
            "Anderson",
            "Thompson",
            "Nguyen",
            "Harris",
            "Robinson",
            "Walker",
            "Young",
            "Allen",
            "King",
            "Wright",
            "Scott",
        ],
        "phone_format": "+61-4{mid}-XXX-XXX",
        "phone_area_codes": None,
        "phone_mid_range": (10, 99),
    },
}

EMAIL_PROVIDERS = [
    "fastmail.io",
    "inboxhub.net",
    "mailnest.com",
    "quickpost.org",
    "dropmail.co",
    "pingbox.net",
    "letterloop.com",
    "postwave.io",
]

INSERT_BATCH_SIZE = 5000
PROGRESS_INTERVAL = 50_000


# ---------------------------------------------------------------------------
# Abstract base seeder
# ---------------------------------------------------------------------------


class BaseSeeder(ABC):
    """Abstract base seeder — data generation only, no DB dependency."""

    _table_name: str

    def __init__(self, config: SeedConfig | None = None):
        self.config = config or SeedConfig()
        self._product_cache: list[dict] = []

    # ------------------------------------------------------------------
    # Abstract interface — implemented per dialect
    # ------------------------------------------------------------------

    @abstractmethod
    def seed(self) -> dict[str, int]:
        """Run the full seed: open DB, generate data, write, close, return stats."""
        ...

    @abstractmethod
    def _create_events_table(self) -> None:
        """Create the events table in the target database."""
        ...

    @abstractmethod
    def _insert_events(self, events: list[tuple]) -> None:
        """Bulk-insert a batch of ``(user_id, event_name, timestamp, props)`` tuples."""
        ...

    # ------------------------------------------------------------------
    # Shared data-generation helpers
    # ------------------------------------------------------------------

    def _generate_traits(self, country_code: str) -> dict:
        t = COUNTRY_TRAITS[country_code]

        first_name = random.choice(t["first_names"])
        last_name = random.choice(t["last_names"])

        # Phone — replace X with random digits, keep the rest as-is
        fmt: str = t["phone_format"]
        if t["phone_area_codes"]:
            fmt = fmt.replace("{area}", random.choice(t["phone_area_codes"]))
        if t["phone_mid_range"]:
            lo, hi = t["phone_mid_range"]
            fmt = fmt.replace("{mid}", str(random.randint(lo, hi)))
        phone = "".join(str(random.randint(0, 9)) if ch == "X" else ch for ch in fmt)

        provider = random.choice(EMAIL_PROVIDERS)
        email_local = (
            f"{first_name.lower()}.{last_name.lower()}{random.randint(1, 999)}"
        )
        email = f"{email_local}@{provider}"

        dob_start = date(1960, 1, 1)
        dob_end = date(2005, 12, 31)
        dob_days = (dob_end - dob_start).days
        dob = dob_start + timedelta(days=random.randint(0, dob_days))

        return {
            "first_name": first_name,
            "last_name": last_name,
            "phone": phone,
            "email": email,
            "date_of_birth": dob.isoformat(),
        }

    def _weighted_choice(self, choices: list[tuple]) -> str:
        items = [c[0] for c in choices]
        weights = [c[1] for c in choices]
        return random.choices(items, weights=weights, k=1)[0]

    def _get_server(self, country_code: str) -> str:
        region = COUNTRY_TO_SERVER_REGION.get(country_code, "us")
        number = random.choice(("1", "2"))
        return f"server.{region}.{number}"

    def events_via_engine(self, config: SimulationConfig) -> Iterator[list[tuple]]:
        """Return event batches via the cohort Engine (honors axes + realism)."""
        from services.event_simulator.simulator.engine import Engine

        return Engine(config, self).run()

    # Conversion event names per domain — used for per-user `completed_purchases`
    # stats, a carry-over from the legacy seeder's stats dict. Any user emitting
    # any of these is counted as "converted".
    _CONVERSION_EVENTS: frozenset[str] = frozenset(
        {
            "Purchase",  # ecommerce, retail, marketplace
            "IAPPurchase",  # casual_game, gaming_hardcore
            "PlanUpgraded",  # saas, streaming
            "PlayCompleted",  # streaming engagement
            "DateScheduled",  # dating
            "Deposit",  # fintech (one of several converter events)
        }
    )

    def _prepare_engine_cfg(self):
        """Resolve the SimulationConfig, applying legacy SeedConfig overrides.

        If the seeder was constructed with an explicit ``SeedConfig`` holding
        ``seed_users`` / ``seed_days`` (the legacy API — used by tests that
        bypass the CLI and env-var plumbing), those values override the
        preset's scale.
        """
        from services.event_simulator.simulator import resolve_config
        from services.event_simulator.simulator.config import ScaleOverride

        cfg = resolve_config(preset_name=None, axis_overrides={})

        legacy_override: dict[str, int] = {}
        if self.config.seed_users is not None:
            legacy_override["total_users"] = self.config.seed_users
        existing = (
            cfg.scale_config.model_dump(exclude_none=True) if cfg.scale_config else {}
        )
        if self.config.seed_days is not None:
            legacy_override["window_days"] = self.config.seed_days
            # The preset's own dates would otherwise win over the days asked for.
            existing.pop("start_date", None)
            existing.pop("end_date", None)
        if legacy_override:
            cfg = cfg.model_copy(
                update={
                    "scale_config": ScaleOverride.model_validate(
                        {**existing, **legacy_override}
                    )
                }
            )
        return cfg

    def _drop_own_table(self, execute: Callable[[str], Any]) -> None:
        """Make room for a new seed, without ever dropping a user's table.

        A foreign table is left in place: the CREATE TABLE that follows then
        fails with the database's own "already exists" error.
        """
        if self._table_name.startswith(OWNED_PREFIX):
            execute(f"DROP TABLE IF EXISTS {self._table_name}")

    def _run_engine_loop(self) -> dict[str, int]:
        """Drive the cohort Engine, insert event batches, return stats.

        Each dialect's ``seed()`` calls this after opening the DB connection
        and creating the events table. Honors every axis the CLI set via env
        vars (SEED_PRESET, SEED_OVERRIDE_*, SEED_RANDOM_SEED, etc).
        Prints a progress line every ``PROGRESS_INTERVAL`` events so that
        long seeds at `scale=large` don't look hung.
        """
        import time as _time

        cfg = self._prepare_engine_cfg()

        total_events = 0
        user_ids: set[str] = set()
        purchase_users: set[str] = set()
        last_progress = 0
        t0 = _time.monotonic()

        for batch in self.events_via_engine(cfg):
            self._insert_events(batch)
            total_events += len(batch)
            for ev in batch:
                user_ids.add(ev[0])
                if ev[1] in self._CONVERSION_EVENTS:
                    purchase_users.add(ev[0])
            if total_events - last_progress >= PROGRESS_INTERVAL:
                elapsed = _time.monotonic() - t0
                rate = total_events / elapsed if elapsed > 0 else 0
                print(
                    f"  {total_events:>10,} events "
                    f"({len(user_ids):>8,} users, "
                    f"{rate:>7,.0f} ev/s, "
                    f"{elapsed:>5.1f}s elapsed)",
                    flush=True,
                )
                last_progress = total_events

        return {
            "total_events": total_events,
            "total_users": len(user_ids),
            "new_users": len(user_ids),
            "returning_users": 0,
            "power_users": 0,
            "browser_only": 0,
            "completed_purchases": len(purchase_users),
        }
