"""What kind of thing a property says, as its name suggests it.

The interface has the same patterns, in ``config/dimension-categories.json``.
"""

import re

PATTERNS: list[tuple[str, list[str]]] = [
    (
        "time",
        [
            r"^ts_",
            r"^timestamp$",
            r"^(date|week|hour|month|quarter|year)$",
            r"_(at|date|time|ts)$",
        ],
    ),
    ("event", [r"^event_", r"^day_of_week$"]),
    (
        "user",
        [
            r"^user_",
            r"_(user|account|customer|tenant)$",
            r"^(email|first_name|last_name|phone|date_of_birth)$",
            r"_(email|first_name|last_name|phone)$",
            r"\.(email|first_name|last_name|phone|date_of_birth)$",
        ],
    ),
    (
        "geography",
        [
            r"(country|city|region|state|geo|locale|timezone)",
            r"(^|_)(pays|ville)(_|$)",
        ],
    ),
    ("device", [r"(device|browser|platform|screen|viewport)", r"(^|_)os(_|$)"]),
    (
        "marketing",
        [
            r"^utm_",
            r"(referrer|campaign|channel|medium|(^|[^e]|[^r]e)source)",
            r"(^|_)(origine?|provenance|canal)(_|$)",
        ],
    ),
    ("other", [r".*"]),
]

_COMPILED: list[tuple[str, list[re.Pattern]]] = [
    (cat, [re.compile(p) for p in patterns]) for cat, patterns in PATTERNS
]


def infer_category(name: str) -> str:
    """Return the dimension category id that best matches the property name."""
    lower = name.lower()
    for cat, regexes in _COMPILED:
        if any(rx.search(lower) for rx in regexes):
            return cat
    return "other"
