import { differenceInCalendarDays } from 'date-fns'
import { bestUnit, PRESETS } from '@/lib/period'
import { writeScope } from '@/lib/scope'
import type { Discovery } from '@/types'

const ALL = { from: null, to: null }
const LAST_MONTH = PRESETS.find(({ id }) => id === '30d')!

/** Where the pages start for a database that was just set up: on days that have events. */
export function firstAddress(connection: string, { first, last }: Discovery['preview']): string {
  const month = LAST_MONTH.range(new Date())
  const range = last && new Date(last) >= month.from! ? month : ALL
  const [from, to] = range.from
    ? [range.from, range.to!]
    : [new Date(first ?? 0), new Date(last ?? 0)]
  const unit = bestUnit(differenceInCalendarDays(to, from) + 1)
  return `/dashboard?${writeScope(new URLSearchParams(), { connection, range, unit, filters: {}, people: null })}`
}
