import { max, min, startOfDay, subDays, subSeconds } from 'date-fns'
import type { DateRange, Granularity } from '@/types'
import type { Period } from './period'

/**
 * The hours, days, weeks… of a period, named like the server names them: "2026-12-07", or
 * "2026-12-13T09". The warehouse keeps times without a zone: everything here is counted in UTC, so
 * that the clock of the browser adds or removes nothing.
 */

/** What the server calls each unit. */
export const COLUMN: Record<Granularity, string> = {
  hour: 'hour_bucket',
  day: 'date',
  week: 'week',
  month: 'month',
  quarter: 'quarter',
  year: 'year',
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** What the clock on the wall says, as if it were in UTC. */
function onTheWall(date: Date): number {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  // Where the clocks change at midnight, that day starts at one o'clock.
  if (date.getTime() === startOfDay(date).getTime()) return day
  return day + date.getHours() * HOUR + date.getMinutes() * MINUTE
}

function startOf(time: number, unit: Granularity): number {
  const date = new Date(time)
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()]
  const day = Math.floor(time / DAY) * DAY
  switch (unit) {
    case 'hour':
      return Math.floor(time / HOUR) * HOUR
    case 'day':
      return day
    case 'week':
      return day - ((date.getUTCDay() + 6) % 7) * DAY
    case 'month':
      return Date.UTC(year, month)
    case 'quarter':
      return Date.UTC(year, month - (month % 3))
    case 'year':
      return Date.UTC(year, 0)
  }
}

function next(start: number, unit: Granularity): number {
  const date = new Date(start)
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()]
  switch (unit) {
    case 'hour':
      return start + HOUR
    case 'day':
      return start + DAY
    case 'week':
      return start + 7 * DAY
    case 'month':
      return Date.UTC(year, month + 1)
    case 'quarter':
      return Date.UTC(year, month + 3)
    case 'year':
      return Date.UTC(year + 1, 0)
  }
}

const nameOf = (time: number, unit: Granularity) =>
  new Date(time).toISOString().slice(0, unit === 'hour' ? 13 : 10)
const timeOf = (bucket: string) => Date.parse(bucket.length > 10 ? `${bucket}:00Z` : bucket)

/** The name of the bucket the server gives, whatever the warehouse adds to it. */
export function bucketOf(value: unknown, unit: Granularity): string {
  return String(value)
    .slice(0, unit === 'hour' ? 13 : 10)
    .replace(' ', 'T')
}

export function bucketsBetween(first: string, last: string, unit: Granularity): string[] {
  const names: string[] = []
  for (let time = timeOf(first); time <= timeOf(last); time = next(time, unit))
    names.push(nameOf(time, unit))
  return names
}

/** Fifty years of days: more than a page can draw. */
const MOST = 20_000

/**
 * From the first of these units to the last one, with those where nothing happened. A date can be
 * wrong: with one in the year 9999, only those that are known, and not millions of empty ones.
 */
export function filled(known: string[], unit: Granularity): string[] {
  if (known.length === 0) return []
  const [first, last] = [known[0], known[known.length - 1]]
  const start = timeOf(first)
  const isTooMany = (timeOf(last) - start) / (next(start, unit) - start) > MOST
  return isTooMany ? known : bucketsBetween(first, last, unit)
}

/** The unit that comes just after this one. */
export function bucketAfter(bucket: string, unit: Granularity): string {
  return nameOf(next(timeOf(bucket), unit), unit)
}

/** Every unit that a period touches. */
export function buckets({ from, to }: Pick<Period, 'from' | 'to'>, unit: Granularity): string[] {
  const start = (date: Date) => nameOf(startOf(onTheWall(date), unit), unit)
  return bucketsBetween(start(from), start(to), unit)
}

/** When a bucket starts, for the clock of the browser. */
const startsAt = (bucket: string) =>
  new Date(bucket.length > 10 ? `${bucket}:00` : `${bucket}T00:00`)

/** The days of a page from one bucket to another one, both whole, or the hours between them. */
export function rangeBetween(
  first: string,
  last: string,
  unit: Granularity,
  page: Period | null,
  now: Date
): DateRange {
  const from = page ? max([startsAt(first), page.from]) : startsAt(first)
  const to = page?.to ?? now
  const after = startsAt(bucketAfter(last, unit))
  return unit === 'hour'
    ? { from, to: min([to, subSeconds(after, 1)]) }
    : { from: startOfDay(from), to: min([startOfDay(to), subDays(after, 1)]) }
}

/** The unit that was going on at the same moment, some days earlier. */
export function sameMoment(bucket: string, unit: Granularity, days: number): string {
  const start = timeOf(bucket)
  const middle = (start + next(start, unit)) / 2
  return nameOf(startOf(middle - days * DAY, unit), unit)
}

/** The ends of a period that are not whole units, and whether the last unit is still going on. */
export function cutEnds({ from, to, open }: Period, unit: Granularity, now: Date) {
  const [first, last] = [onTheWall(from), onTheWall(to)]
  const end = next(startOf(last, unit), unit)
  return {
    first: startOf(first, unit) < first,
    last: open || end - last > MINUTE, // a day ends at 23:59
    isNow: onTheWall(now) < end,
  }
}

/** The same for everything there is: nobody knows when the first unit really started. */
export function openEnds(names: string[], unit: Granularity, now: Date) {
  const isNow = names.at(-1) === nameOf(startOf(onTheWall(now), unit), unit)
  return { first: true, last: isNow, isNow }
}

/**
 * What to say of a unit that is not whole: it is still going on, or the period cuts it. Nobody
 * knows when "all the time" really started.
 */
export function partOf(name: string, period: Period | null, unit: Granularity, now: Date): string {
  const at = (date: Date) => nameOf(startOf(onTheWall(date), unit), unit)
  if (!period) return name === at(now) ? 'so far' : ''
  const { first, last, isNow } = cutEnds(period, unit, now)
  if (last && name === at(period.to)) return isNow ? 'so far' : 'in part'
  return first && name === at(period.from) ? 'in part' : ''
}

const say = (time: number, options: Intl.DateTimeFormatOptions) =>
  new Date(time).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })

/** Each bucket in full, for a sentence, and as short as it gets, for an axis. */
export function bucketNames(names: string[], unit: Granularity) {
  const times = names.map(timeOf)
  const spread = Math.max(...times) - Math.min(...times)
  const years = new Set(names.map((name) => name.slice(0, 4))).size

  const label = (name: string, short: boolean): string => {
    const time = timeOf(name)
    const year = name.slice(0, 4)
    // From November to February, nobody wonders which December it is.
    const day =
      say(time, { month: 'short', day: 'numeric' }) + (spread > 360 * DAY ? `, ${year}` : '')
    switch (unit) {
      case 'hour':
        return short && spread < DAY ? `${name.slice(11)}:00` : `${day}, ${name.slice(11)}:00`
      case 'day':
        return day
      case 'week':
        return short ? day : `week of ${day}`
      case 'month':
        return say(time, { month: short ? 'short' : 'long' }) + (years > 1 ? ` ${year}` : '')
      case 'quarter':
        return `Q${Math.floor(new Date(time).getUTCMonth() / 3) + 1} ${year}`
      case 'year':
        return year
    }
  }
  return {
    labels: names.map((name) => label(name, false)),
    ticks: names.map((name) => label(name, true)),
  }
}
