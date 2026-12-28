"""Days, weeks, months... Each one is known by its first day."""

from datetime import date, timedelta

# From the first day of a unit, this many days later is in the next one.
LONGEST = {"day": 1, "week": 7, "month": 31, "quarter": 92, "year": 366}

# A later date is no moment: many programs write 9999-12-31 for "never".
LATEST = date(2099, 12, 30)


def day_of(value: object) -> date:
    """The day of a date or a timestamp, which SQLite gives as text."""
    return date.fromisoformat(str(value)[:10])


def start_of(unit: str, day: date) -> date:
    match unit:
        case "week":
            return day - timedelta(days=day.weekday())
        case "month":
            return day.replace(day=1)
        case "quarter":
            return day.replace(month=day.month - (day.month - 1) % 3, day=1)
        case "year":
            return day.replace(month=1, day=1)
    return day


def next_unit(unit: str, first_day: date) -> date:
    return start_of(unit, first_day + timedelta(days=LONGEST[unit]))


def last_day(unit: str, first_day: date) -> date:
    if date.max - first_day < timedelta(days=LONGEST[unit]):
        return date.max  # nothing comes next
    return next_unit(unit, first_day) - timedelta(days=1)


def best_unit(days: int | None) -> str:
    """The one that draws a period well. The interface has the same, in lib/period.ts."""
    if days is None or days > 200:
        return "month"
    return "week" if days > 31 else "day"


def is_over(unit: str, first_day: date) -> bool:
    return next_unit(unit, first_day) <= date.today()


def said_unit(unit: str, first_day: date) -> str:
    """After "in" or "on": ``the week of Jan 19``, ``January 2026``."""
    day = f"{first_day:%b} {first_day.day}"
    match unit:
        case "week":
            return f"the week of {day}"
        case "month":
            return f"{first_day:%B %Y}"
        case "quarter":
            return f"Q{(first_day.month + 2) // 3} {first_day.year}"
        case "year":
            return str(first_day.year)
    return day
