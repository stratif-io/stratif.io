import {
  bucketNames,
  bucketOf,
  buckets,
  cutEnds,
  filled,
  openEnds,
  sameMoment,
} from '@/lib/buckets'
import { earlier, type Period } from '@/lib/period'
import { changeOf, counted, duration, people, signed, versus } from '@/lib/words'
import type { Days, Granularity, MissionControlTrendPoint } from '@/types'
import type { Measure } from './measures'
import { cameIn } from './story'

export interface Figures {
  people: number
  events?: number
  visits?: number
  /** Time of a visit, on average. */
  seconds?: number
}

/**
 * What happened, in two sentences. `before` counts the people of the period before: `null` when the
 * warehouse has none, and nothing when these people cannot be compared. Everything there is has
 * none: it says how long it is, once we know what days were `told`.
 */
export function overviewOf(
  now: Figures,
  before: number | null | undefined,
  days: number | null,
  told?: Days | null
) {
  const { events, visits, seconds } = now
  const isKnown = events !== undefined && visits !== undefined && seconds !== undefined
  // A visit with a single event has no end: nobody knows how long it is.
  const long = seconds ? ` of ${duration(seconds)} on average` : ''
  return {
    title: told
      ? cameIn(now.people, told)
      : people(now.people) + versus(changeOf(now.people, before), days ?? 0),
    detail: isKnown
      ? [
          `${counted(events, 'event')} in ${counted(visits, 'visit')}${long}.`,
          days !== null && before === null && 'There is no earlier period to compare with.',
        ]
          .filter(Boolean)
          .join(' ')
      : undefined,
  }
}

/** A number as people read it, and how much it changed. */
export function sizeOf({ format, isShare }: Measure, now: number, before?: number | null) {
  const change = changeOf(now, before)
  return {
    value: format(now),
    change: isShare && change !== null ? inPoints(100 * (now - before!)) : signed(change),
  }
}

function inPoints(points: number): string {
  const size = Math.abs(points).toFixed(1)
  return size === '0.0' ? 'no change' : `${points < 0 ? '−' : '+'}${size} points`
}

interface CurveInput {
  measure: Measure
  rows: MissionControlTrendPoint[]
  /** The same, one period earlier. */
  before: MissionControlTrendPoint[] | null
  unit: Granularity
  period: Period | null
  today: Date
}

/** One number per unit, and the same moments of the period before. */
export function curveOf({ measure, rows, before, unit, period, today }: CurveInput) {
  const known = rows.map(({ date }) => bucketOf(date, unit)).sort()
  const every = period ? buckets(period, unit) : filled(known, unit)
  const cut = period ? cutEnds(period, unit, today) : openEnds(every, unit, today)
  const { needsWhole } = measure
  const names = needsWhole ? every.slice(Number(cut.first), cut.last ? -1 : undefined) : every
  const values = byUnit(rows, unit)
  return {
    /** The first day of each one. */
    names,
    now: names.map((name) => values.get(name) ?? 0),
    before: before && period ? earlierOf(names, before, unit, period) : undefined,
    ...bucketNames(names, unit),
    open: needsWhole ? { first: false, last: false, isNow: false } : cut,
  }
}

const byUnit = (rows: MissionControlTrendPoint[], unit: Granularity) =>
  new Map(rows.map(({ date, value }) => [bucketOf(date, unit), value]))

/** The same moments of the period before. Nothing for those that it does not touch. */
function earlierOf(
  names: string[],
  rows: MissionControlTrendPoint[],
  unit: Granularity,
  period: Period
) {
  const values = byUnit(rows, unit)
  const asked = buckets(earlier(period), unit)
  return names.map((name) => {
    const then = sameMoment(name, unit, period.days)
    return asked.includes(then) ? (values.get(then) ?? 0) : null
  })
}

/** The points of a curve that some days touch. Each one is named by its first day. */
export function stretchOf(names: string[], { from, to }: Days): [number, number] | undefined {
  const touched = names.flatMap((name, i) => {
    const [day, isHour] = [name.slice(0, 10), name.length > 10]
    const next = names[i + 1]
    const isOver = isHour ? day < from : Boolean(next && next <= from)
    return day <= to && !isOver ? [i] : []
  })
  return touched.length ? [touched[0], touched[touched.length - 1]] : undefined
}
