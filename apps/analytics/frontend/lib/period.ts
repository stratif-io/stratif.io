import {
  addDays,
  addMinutes,
  differenceInCalendarDays,
  endOfDay,
  endOfMonth,
  endOfQuarter,
  format,
  isSameDay,
  isSameYear,
  isValid,
  startOfDay,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
  subDays,
  subMonths,
  subQuarters,
  subWeeks,
} from 'date-fns'
import type { DateRange, Granularity } from '@/types'

/** The period of a question, once we know what time it is. */
export interface Period {
  from: Date
  to: Date
  /** The days it touches, whole or not. */
  days: number
  /** The last day is not over: it stops now. */
  open: boolean
}

export interface Preset {
  id: string
  label: string
  /** Days without hours: they are whole days. */
  range: (now: Date) => DateRange
}

const lastDays = (days: number) => (now: Date) => ({ from: subDays(now, days - 1), to: now })
const lastMonths = (months: number) => (now: Date) => ({
  from: addDays(subMonths(now, months), 1),
  to: now,
})
const MONDAY = { weekStartsOn: 1 } as const

export const PRESETS: Preset[] = [
  { id: 'today', label: 'Today', range: lastDays(1) },
  {
    id: 'yesterday',
    label: 'Yesterday',
    range: (now: Date) => ({ from: subDays(now, 1), to: subDays(now, 1) }),
  },
  { id: '7d', label: 'Last 7 days', range: lastDays(7) },
  { id: '14d', label: 'Last 14 days', range: lastDays(14) },
  { id: '30d', label: 'Last 30 days', range: lastDays(30) },
  { id: '90d', label: 'Last 90 days', range: lastDays(90) },
  { id: '6m', label: 'Last 6 months', range: lastMonths(6) },
  { id: '12m', label: 'Last 12 months', range: lastMonths(12) },
  {
    id: 'this_week',
    label: 'This week',
    range: (now: Date) => ({ from: startOfWeek(now, MONDAY), to: now }),
  },
  {
    id: 'last_week',
    label: 'Last week',
    range: (now: Date) => {
      const monday = startOfWeek(now, MONDAY)
      return { from: subWeeks(monday, 1), to: subDays(monday, 1) }
    },
  },
  {
    id: 'this_month',
    label: 'This month',
    range: (now: Date) => ({ from: startOfMonth(now), to: now }),
  },
  {
    id: 'last_month',
    label: 'Last month',
    range: (now: Date) => ({
      from: startOfMonth(subMonths(now, 1)),
      to: endOfMonth(subMonths(now, 1)),
    }),
  },
  {
    id: 'this_quarter',
    label: 'This quarter',
    range: (now: Date) => ({ from: startOfQuarter(now), to: now }),
  },
  {
    id: 'last_quarter',
    label: 'Last quarter',
    range: (now: Date) => ({
      from: startOfQuarter(subQuarters(now, 1)),
      to: endOfQuarter(subQuarters(now, 1)),
    }),
  },
  { id: 'ytd', label: 'This year', range: (now: Date) => ({ from: startOfYear(now), to: now }) },
  { id: 'all_time', label: 'All time', range: () => ({ from: null, to: null }) },
].map((preset) => ({ ...preset, range: (now) => wholeDays(preset.range(now)) }))

function wholeDays({ from, to }: DateRange): DateRange {
  return { from: from && startOfDay(from), to: to && startOfDay(to) }
}

export function presetOf(range: DateRange, now: Date): Preset | undefined {
  const same = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime()
  return PRESETS.find((preset) => {
    const { from, to } = preset.range(now)
    return same(from, range.from) && same(to, range.to)
  })
}

/**
 * What time it is for the warehouse. It keeps local times or UTC, nobody knows which: the later of
 * the two leaves no event out. Rounded, so that the same question is not asked twice in a row.
 */
export function clock(now = new Date(), offset = now.getTimezoneOffset()): Date {
  const latest = offset > 0 ? addMinutes(now, offset) : now
  const step = 5 * 60_000
  return new Date(Math.ceil(latest.getTime() / step) * step)
}

const isMidnight = (date: Date) => date.getTime() === startOfDay(date).getTime()
const isDayEnd = (date: Date) => date.getTime() === endOfDay(date).getTime()

/** `null` when it goes back to the first event. */
export function periodOf({ from, to }: DateRange, now: Date): Period | null {
  if (!from || !to) return null
  const end = isMidnight(to) ? endOfDay(to) : to
  const open = end > now && from < now
  return { from, to: open ? now : end, days: differenceInCalendarDays(to, from) + 1, open }
}

/** The period before: as many days, and the same hours when the last day is not over. */
export function earlier({ from, to, days }: Period): Period {
  return { from: subDays(from, days), to: subDays(to, days), days, open: false }
}

/** The way the server takes them. */
export function dates(period: Period | null): { start_date?: string; end_date?: string } {
  if (!period) return {}
  const { from, to } = period
  return {
    start_date: format(from, isMidnight(from) ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss"),
    end_date: format(to, isDayEnd(to) ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss"),
  }
}

/** " by Nov 30": the last day that counts, once it is over. Nobody looked further. */
export function byEnd(last: Date, now: Date): string {
  const day = startOfDay(last)
  return day < startOfDay(now) ? ` by ${said({ from: day, to: day }, now).words}` : ''
}

/** The period in the sentence: a small word, then the ones that can change. */
export function said({ from, to }: DateRange, now: Date): { before: string; words: string } {
  if (!from || !to) return { before: 'since', words: 'the first event' }

  const day = (date: Date) => format(date, 'MMM d')
  const year = (date: Date) => (isSameYear(date, now) ? '' : format(date, ', yyyy'))
  const hours = !isMidnight(from) || !isMidnight(to)
  if (isSameDay(from, to)) {
    if (hours)
      return {
        before: 'on',
        words: `${day(from)}${year(from)}, from ${format(from, 'HH:mm')} to ${format(to, 'HH:mm')}`,
      }
    if (isSameDay(from, now)) return { before: '', words: 'today' }
    if (isSameDay(from, subDays(now, 1))) return { before: '', words: 'yesterday' }
    return { before: 'on', words: day(from) + year(from) }
  }
  const time = (date: Date) => (isMidnight(date) ? '' : ` at ${format(date, 'HH:mm')}`)
  const once = isSameYear(from, to) ? '' : year(from)
  return {
    before: 'between',
    words: `${day(from)}${once}${time(from)} and ${day(to)}${year(to)}${time(to)}`,
  }
}

/** "13 weeks", "week", "30 days", "day". */
export function span(days: number): string {
  if (days === 1) return 'day'
  if (days === 7) return 'week'
  return days % 7 ? `${days} days` : `${days / 7} weeks`
}

/** The units that give at least two points, and not thousands of them. */
const UNITS: [Granularity, least: number, most: number][] = [
  ['hour', 1, 14],
  ['day', 2, 400],
  ['week', 14, Infinity],
  ['month', 56, Infinity],
  ['quarter', 180, Infinity],
  ['year', 500, Infinity],
]

export function unitsFor(days: number | null): Granularity[] {
  if (days === null) return ['day', 'week', 'month', 'quarter', 'year']
  return UNITS.filter(([, least, most]) => least <= days && days <= most).map(([unit]) => unit)
}

export function bestUnit(days: number | null): Granularity {
  if (days === 1) return 'hour'
  if (days === null || days > 200) return 'month'
  return days > 31 ? 'week' : 'day'
}

/** The same unit if it still makes sense for these days, or the best one. */
export function fit(unit: Granularity, days: number | null): Granularity {
  return unitsFor(days).includes(unit) ? unit : bestUnit(days)
}

/** The points that a curve can have before they are too close to one another. */
const MOST_POINTS = 62
const LASTS = { hour: 1 / 24, day: 1, week: 7, month: 30, quarter: 91, year: 365 }

/**
 * To look closer at some days: the shortest unit whose points can still be told apart, among those
 * by which the number can be counted. Never a longer one than now.
 */
export function closer(unit: Granularity, days: number, never: Granularity[] = []): Granularity {
  const units = UNITS.map(([one]) => one).filter((one) => !never.includes(one))
  return units.find((one) => one === unit || days / LASTS[one] <= MOST_POINTS)!
}

const inAddress = (date: Date) =>
  format(date, isMidnight(date) ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss").replace(
    /(:\d\d):00$/,
    '$1'
  )

export function writePeriod({ from, to }: DateRange): Record<string, string> {
  return from && to ? { from: inAddress(from), to: inAddress(to) } : { period: 'all' }
}

export function parsePeriod(params: URLSearchParams): DateRange | null {
  if (params.get('period') === 'all') return { from: null, to: null }
  // Without a time, "2026-12-13" would be midnight in UTC, which is another day here.
  const parse = (text: string | null) =>
    new Date(text?.length === 10 ? `${text}T00:00` : (text ?? ''))
  const from = parse(params.get('from'))
  const to = parse(params.get('to'))
  return isValid(from) && isValid(to) ? { from, to } : null
}
