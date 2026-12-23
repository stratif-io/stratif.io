const DAY_MS = 86_400_000;

/** `start` is null for a story that could happen any time. */
const dateOf = (start: string, day: number) =>
  new Date(Date.parse(start) + day * DAY_MS);

const write = (date: Date, options: Intl.DateTimeFormatOptions) =>
  date.toLocaleDateString("en-US", { timeZone: "UTC", ...options });

/** "Jul 12, 2011", or "Day 190". */
export const nameDay = (start: string | null, day: number) =>
  start
    ? write(dateOf(start, day), {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : `Day ${day}`;

/** 66127 → "18:22:07" */
export const nameTime = (seconds: number) =>
  [seconds / 3600, (seconds / 60) % 60, seconds % 60]
    .map((part) => String(Math.floor(part)).padStart(2, "0"))
    .join(":");

/** "Jan 2011 to Dec 2012", or "364 days". */
export function namePeriod(start: string | null, days: number): string {
  if (!start) return `${days} days`;
  const month = (day: number) =>
    write(dateOf(start, day), { year: "numeric", month: "short" });
  return `${month(0)} to ${month(days - 1)}`;
}

export interface Tick {
  day: number;
  name: string;
}

/** Days that people talk about: D7, D30, D90. */
export const ageTicks = (days: number): Tick[] =>
  (days > 400
    ? [90, 180, 365, 730, 1095]
    : days > 60
      ? [7, 30, 90, 180, 270]
      : [1, 7, 14, 21, 30, 45]
  )
    .filter((day) => day < days * 0.95)
    .map((day) => ({ day, name: `D${day}` }));

/** The first day of some months, as far apart as the story is long. */
export function dateTicks(
  start: string | null,
  from: number,
  days: number,
): Tick[] {
  if (days <= 60) {
    return [0, 14, 28, 42]
      .filter((day) => day < days * 0.9)
      .map((day) => ({ day: from + day, name: nameDay(start, from + day) }));
  }
  if (!start) {
    // "Day 7" is longer than "D7": it needs some room before the next one.
    return ageTicks(days)
      .filter(({ day }) => day > days * 0.05)
      .map(({ day }) => ({
        day: from + day,
        name: nameDay(start, from + day),
      }));
  }
  const every = days > 1000 ? 12 : days > 500 ? 6 : days > 200 ? 3 : 1;
  const ticks: Tick[] = [];
  for (let day = from; day < from + days * 0.95; day++) {
    const date = dateOf(start, day);
    if (date.getUTCDate() === 1 && date.getUTCMonth() % every === 0) {
      ticks.push({
        day,
        name: write(date, { year: "numeric", month: "short" }),
      });
    }
  }
  return ticks;
}
