import { count, percent, type CurvesProps } from '@stratif-io/design-system'
import { bucketAfter, bucketNames, bucketOf } from '@/lib/buckets'
import { mean, sum } from '@/lib/numbers'
import { daysIn } from '@/lib/people'
import { people } from '@/lib/words'
import type { RetentionCohort, Stitch } from '@/types'
import { isLong, type Unit } from './units'

/** People who arrived together, and how many of them came back in unit 1, 2, 3… */
interface Arrival {
  start: string
  size: number
  back: (number | null)[]
}

const FAR = 30 // the server follows days further than anybody reads
const SIDE = 3 // rows on each side of a change
const EARLY = [1, 2, 3, 4] // the units where a change shows
const BIG = 0.05
// Standard errors. High: among many places to cut, chance alone makes one look good.
const SURE = 3

/** Who comes back, and since when it is not like before. */
export function retentionOf(cohorts: RetentionCohort[], unit: Unit) {
  const arrivals = [...cohorts].reverse().map((row): Arrival => ({
    start: bucketOf(row.cohort_date, unit),
    size: row.cohort_size,
    back: row.people_series.slice(1, FAR + 1),
  }))
  const { labels, ticks } = bucketNames(
    arrivals.map(({ start }) => start),
    unit
  )
  const units = Math.max(0, ...arrivals.map(({ back }) => back.filter(isOver).length))
  const turn = turnOf(arrivals)
  const since = turn.at < 0 ? '' : unit === 'week' ? ticks[turn.at] : labels[turn.at]
  return {
    /** The first day of each row. */
    starts: arrivals.map(({ start }) => start),
    rows: arrivals.map(({ size, back }, k) => ({
      label: ticks[k],
      size,
      shares: back.slice(0, units).map((n) => n && n / size),
    })),
    /** The first row that is not like the ones before, or -1. */
    turn: turn.at,
    since: arrivals[turn.at]?.start,
    sets: setsOf(arrivals, turn.at, since),
    example: exampleOf(arrivals, labels, unit),
    isNobody: isNobody(arrivals),
    ...(turn.at < 0 ? say(arrivals, unit) : sayTurn(arrivals, turn, since, unit)),
  }
}

/** Those who arrived in a unit, or those of them who came back so many units later. */
export function behind(start: string, later: number, unit: Unit) {
  const isDay = unit === 'day'
  const arrived = { analysis: 'lifecycle', count: 'New', row: start, ...(!isDay && { unit }) }
  let then = start
  for (let i = 0; i < later; i++) then = bucketAfter(then, unit)
  const days = daysIn(then, unit, null)
  const thread: Stitch[] = later ? [arrived, days] : [arrived]
  return { thread, first: start, last: days.to }
}

/** Whether some of them had the time to come back, and no one ever did. */
const isNobody = (rows: Arrival[]) =>
  known(rows, 1).length > 0 && !rows.some(({ back }) => back.some(Boolean))

const isOver = (back: number | null | undefined) => back !== null && back !== undefined
/** The furthest of the first units that these people can speak for. */
const furthest = (isKnown: (unit: number) => boolean) => Math.max(1, ...EARLY.filter(isKnown))

/** Those who have lived this unit to its end. */
const known = (rows: Arrival[], unit: number) => rows.filter(({ back }) => isOver(back[unit - 1]))

/** How many people have lived a unit to its end, and the share of them who came back in it. */
function lived(rows: Arrival[], unit: number) {
  const over = known(rows, unit)
  const all = sum(over.map(({ size }) => size))
  return { all, share: all ? sum(over.map(({ back }) => back[unit - 1]!)) / all : null }
}

const share = (rows: Arrival[], unit: number) => lived(rows, unit).share

/** How much more people come back in a unit, and how many standard errors it makes. */
function gapOf(before: Arrival[], since: Arrival[], unit: number) {
  const [a, b] = [lived(before, unit), lived(since, unit)]
  if (a.share === null || b.share === null) return []
  const gain = b.share - a.share
  const both = (a.all * a.share + b.all * b.share) / (a.all + b.all)
  const error = Math.sqrt(both * (1 - both) * (1 / a.all + 1 / b.all))
  return [{ gain, errors: gain && gain / error }]
}

/** Where to cut, so that the people on each side are the least alike. */
function turnOf(rows: Arrival[]) {
  let best = { at: -1, gain: 0, weight: 0 }
  for (let at = SIDE; at <= rows.length - SIDE; at++) {
    const gaps = EARLY.flatMap((unit) => gapOf(rows.slice(0, at), rows.slice(at), unit))
    const gain = mean(gaps.map((gap) => gap.gain))
    const isSure = Math.abs(mean(gaps.map((gap) => gap.errors))) > SURE
    // The same change is surer in the middle, with many rows on each side.
    const weight = Math.abs(gain) * Math.sqrt(at * (rows.length - at))
    if (isSure && Math.abs(gain) > BIG && weight > best.weight) best = { at, gain, weight }
  }
  return best
}

/** One row alone does not make a curve, unless there is only one. */
function curveOf(rows: Arrival[]): number[] {
  const shares: number[] = []
  while (known(rows, shares.length + 1).length >= Math.min(2, rows.length))
    shares.push(share(rows, shares.length + 1)!)
  return shares
}

function setsOf(rows: Arrival[], at: number, since: string): CurvesProps['sets'] {
  if (!rows.length) return []
  if (at < 0) return [{ name: 'everybody', kind: 'since', shares: curveOf(rows) }]
  return [
    { name: 'before', kind: 'before', shares: curveOf(rows.slice(0, at)) },
    { name: `since ${since}`, kind: 'since', shares: curveOf(rows.slice(at)) },
  ]
}

const later = (units: number, unit: Unit) =>
  units === 1 ? `A ${unit} later` : `${['Two', 'Three', 'Four'][units - 2]} ${unit}s later`

function say(rows: Arrival[], unit: Unit) {
  const first = share(rows, 1)
  if (first === null)
    return {
      title: 'It is too early to tell',
      detail: `The ${unit} after they arrived is not over yet.`,
    }
  if (isNobody(rows))
    return {
      title: `Nobody comes back the ${unit} after they arrive`,
      detail: isLong(unit)
        ? 'Some tools, like Umami, give everybody a new identity each month.'
        : undefined,
    }
  const last = furthest((units) => known(rows, units).length > 0)
  return {
    title: `${percent(first)} of people come back the ${unit} after they arrive`,
    detail:
      last > 1
        ? `${later(last, unit)}, ${percent(share(rows, last)!)} of them are still here.`
        : undefined,
  }
}

function sayTurn(
  rows: Arrival[],
  { at, gain }: { at: number; gain: number },
  since: string,
  unit: Unit
) {
  const [before, now] = [rows.slice(0, at), rows.slice(at)]
  const last = furthest((units) => known(now, units).length > 1)
  return {
    title: `People who arrived since ${since} come back ${gain > 0 ? 'more' : 'less'}`,
    detail: `${later(last, unit)}, ${percent(share(now, last)!)} of them are here again, against ${percent(share(before, last)!)} of those who arrived before.`,
  }
}

/** One row of the table, in full. */
function exampleOf(rows: Arrival[], labels: string[], unit: Unit) {
  const units = known(rows, 2).length ? 2 : 1
  const row = known(rows, units).at(-1)
  if (!row) return undefined
  const { size, back } = row
  const when = { day: 'on', week: 'in the', month: 'in', quarter: 'in', year: 'in' }[unit]
  const n = back[units - 1]!
  return [
    `${people(size)} arrived ${when} ${labels[rows.indexOf(row)]}.`,
    `${later(units, unit)}, ${count(n)} of them came back: ${percent(n / size)}.`,
    `A ${unit} that is not over stays empty.`,
  ].join(' ')
}
