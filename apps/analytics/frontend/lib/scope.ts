import type { DateRange, Granularity } from '@/types'
import type { Filters } from './conditions'
import { bestUnit, clock, fit, parsePeriod, periodOf, writePeriod } from './period'

/** What every page asks about: where, when, with which conditions, and about whom. */
export interface Scope {
  connection: string | null
  range: DateRange
  unit: Granularity
  filters: Filters
  /** Only the people at the end of these threads, as the server takes them (see `people.ts`). */
  people: string | null
}

const FILTER = 'f_'
const OF_FILTERS = /^(f|filter)_/ // older versions had the long one too
const PEOPLE = 'who'
const NAMES = ['conn', 'from', 'to', 'period', 'per', PEOPLE]
const isOurs = (name: string) => NAMES.includes(name) || OF_FILTERS.test(name)
const UNITS: Granularity[] = ['hour', 'day', 'week', 'month', 'quarter', 'year']

/**
 * The scope in the address, completed with the last one. An address that says when says it all:
 * somebody who opens it must not see their own conditions in it.
 */
export function readScope(address: URLSearchParams, last: Scope): Scope {
  const range = parsePeriod(address)
  const filters = [...address]
    .filter(([name, value]) => OF_FILTERS.test(name) && value)
    .map(([name, value]) => [name.replace(OF_FILTERS, ''), value])
  const per = address.get('per') as Granularity
  const people = address.get(PEOPLE)
  return {
    connection: address.get('conn') ?? last.connection,
    range: range ?? last.range,
    unit: fit(UNITS.includes(per) ? per : last.unit, daysOf(range ?? last.range)),
    filters: range || filters.length ? Object.fromEntries(filters) : last.filters,
    people: range ? people : (people ?? last.people),
  }
}

export function writeScope(address: URLSearchParams, scope: Scope): URLSearchParams {
  const next = new URLSearchParams([...address].filter(([name]) => !isOurs(name)))
  if (scope.connection) next.set('conn', scope.connection)
  for (const [name, value] of Object.entries(writePeriod(scope.range))) next.set(name, value)
  next.set('per', scope.unit)
  for (const [name, value] of Object.entries(scope.filters))
    if (value) next.set(FILTER + name, value)
  if (scope.people) next.set(PEOPLE, scope.people)
  return next
}

/** The rest of the address: what only this page understands. */
export function pageWords(address: URLSearchParams): string {
  return new URLSearchParams([...address].filter(([name]) => !isOurs(name))).toString()
}

const daysOf = (range: DateRange) => periodOf(range, clock())?.days ?? null

/** The unit of another period: the best one again, unless somebody chose this one. */
export function follow({ range, unit }: Pick<Scope, 'range' | 'unit'>, to: DateRange): Granularity {
  const days = daysOf(to)
  return unit === bestUnit(daysOf(range)) ? bestUnit(days) : fit(unit, days)
}
