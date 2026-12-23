import { addDays, differenceInCalendarDays, format, startOfDay } from 'date-fns'
import type { DateRange } from '@/types'

const WEEK = 7
const YEAR = 53 * WEEK

/** How many days of events the strip of the period menu can need. */
export const MOST_DAYS = 2 * YEAR

/**
 * The events of the last year, week by week, or of the last two when the period starts before.
 * `counts` has one number per day: "2026-12-13".
 */
export function historyOf(counts: Map<string, number>, { from }: DateRange, now: Date) {
  const midnight = (day: string) => new Date(`${day}T00:00`)
  const today = startOfDay(now)
  const oldest = from ?? midnight([...counts.keys()].sort()[0])
  const days = differenceInCalendarDays(today, oldest) < YEAR ? YEAR : MOST_DAYS
  const start = addDays(today, 1 - days)

  const values = Array.from({ length: days / WEEK }, () => 0)
  for (const [day, events] of counts) {
    const week = Math.floor(differenceInCalendarDays(midnight(day), start) / WEEK)
    if (week >= 0 && week < values.length) values[week] += events
  }

  const everyMonth = days === YEAR
  const marks = Array.from({ length: days }, (_, at) => ({ at, day: addDays(start, at) }))
    .filter(({ day }) => day.getDate() === 1 && (everyMonth || day.getMonth() % 3 === 0))
    .map(({ at, day }) => ({ at, label: format(day, day.getMonth() ? 'MMM' : 'yyyy') }))

  return {
    /** The first day of the strip, and how many there are. */
    start,
    days,
    values,
    marks,
    at: (date: Date) => Math.max(0, Math.min(days - 1, differenceInCalendarDays(date, start))),
  }
}
