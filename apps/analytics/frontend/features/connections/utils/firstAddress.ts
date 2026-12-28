import { differenceInCalendarDays } from 'date-fns'
import { bestUnit, PRESETS } from '@/lib/period'
import { writeScope } from '@/lib/scope'
import type { Discovery } from '@/types'

const MOST = 5_000_000 // events, for pages that answer in a few seconds
const LONGEST_FIRST = ['all_time', '12m', '6m', '90d', '30d']

/**
 * Where the pages start for a database that was just set up: on its whole history, or on as much of
 * it as can be read quickly.
 */
export function firstAddress(
  connection: string,
  { events, first, last }: Discovery['preview']
): string {
  const [start, end] = [new Date(first ?? 0), new Date(last ?? 0)]
  /** The days that have events, from this one on. */
  const daysSince = (day: Date | null) =>
    differenceInCalendarDays(end, day && day > start ? day : start) + 1
  const perDay = events / daysSince(null)
  const periods = LONGEST_FIRST.map((id) => PRESETS.find((one) => one.id === id)!)
    .map((preset) => preset.range(new Date()))
    .map((range) => ({ range, days: daysSince(range.from) }))
    .filter(({ days }) => days > 0)
  const quick = periods.find(({ days }) => days * perDay <= MOST)
  const { range, days } = quick ?? periods[periods.length - 1]
  const scope = { connection, range, unit: bestUnit(days), filters: {}, people: null }
  return `/dashboard?${writeScope(new URLSearchParams(), scope)}`
}
