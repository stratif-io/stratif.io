import { percent } from '@stratif-io/design-system'
import {
  COLUMN,
  bucketNames,
  bucketOf,
  buckets,
  bucketsBetween,
  cutEnds,
  openEnds,
} from '@/lib/buckets'
import { valueName, type Property } from '@/lib/conditions'
import type { Period } from '@/lib/period'
import { capital, changeOf, versus } from '@/lib/words'
import type { Granularity } from '@/types'
import { saidMeasure, type Measure } from './measures'

type Row = Record<string, unknown>

export interface TrendInput {
  measure: Measure
  /** Which property separates the parts, if any. */
  split: Property | null
  unit: Granularity
  period: Period | null
  now: Date
  /** The values of the split over the year, the most common first. */
  order: string[]
  /** One row per unit and value. */
  parts: Row[]
  /** One row per unit, and one per value, when the parts do not add up by themselves. */
  whole?: Row[]
  totals?: Row[]
  total?: number
  /** The same numbers, one period earlier. */
  before?: { total: number; totals: Row[] } | null
}

export interface Line {
  name: string
  values: number[]
  total: number
  change: number | null
  /** Several values put together. */
  isOthers?: boolean
}

const LAYERS = 8 // as many as there are tones
const BIG = 0.08 // smaller jumps happen every week
const CLOSE = 0.01
const LEVEL = { up: 'higher', down: 'lower', same: 'the same' }

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/** What the server says about a measure over time, ready to be drawn and to be said. */
export function trendOf(input: TrendInput) {
  const { measure, split, unit, period, now, order, parts, whole, before } = input
  const number = (row: Row) => Number(row[measure.column] ?? 0)
  const nameOf = (row: Row) => (split ? valueName(split, row[split.name]) : '')

  // Every unit of the period, and any other that the server may know.
  const known = [...new Set(parts.map((row) => bucketOf(row[COLUMN[unit]], unit)))].sort()
  const names = period
    ? [...new Set([...buckets(period, unit), ...known])].sort()
    : known.length
      ? bucketsBetween(known[0], known[known.length - 1], unit)
      : []
  const { labels, ticks } = bucketNames(names, unit)
  const open = period ? cutEnds(period, unit, now) : openEnds(names, unit, now)

  const at = new Map(names.map((name, i) => [name, i]))
  const fill = (rows: Row[]) => {
    const values = names.map(() => 0)
    for (const row of rows) values[at.get(bucketOf(row[COLUMN[unit]], unit))!] += number(row)
    return values
  }
  const byName = new Map<string, Row[]>()
  for (const row of parts) {
    const name = nameOf(row)
    if (!byName.has(name)) byName.set(name, [])
    byName.get(name)!.push(row)
  }
  const totalOf = new Map(input.totals?.map((row) => [nameOf(row), number(row)]))
  const earlier = new Map(before?.totals.map((row) => [nameOf(row), number(row)]))
  const series = [...byName]
    .map(([name, rows]): Line => {
      const values = fill(rows)
      const total = totalOf.get(name) ?? sum(values)
      return { name, values, total, change: changeOf(total, earlier.get(name)) }
    })
    .filter((line) => line.total)
    .sort((a, b) => b.total - a.total)

  const stacked = names.map((_, i) => sum(series.map(({ values }) => values[i])))
  const all = whole ? fill(whole) : stacked
  const total = input.total ?? sum(all)
  const addsUp = all.every((value, i) => Math.abs(stacked[i] - value) <= CLOSE * value)
  const apart =
    Boolean(split) && !(measure.adds === 'always' || (measure.adds === 'maybe' && addsUp))

  const jump = jumpOf(all, open, unit)
  return {
    names,
    labels,
    ticks,
    open,
    series,
    all,
    total,
    apart,
    /** What a drawing in layers shows, from the ground up. */
    figure: layersOf(series, order),
    mark: jump && { at: jump.at, text: `+${percent(jump.size)} in one ${unit}` },
    title: titleOf(measure, total, before?.total, period),
    detail: [lead(input, series, total), jump && rise(labels[jump.at], jump.size, unit)]
      .filter(Boolean)
      .join(' '),
  }
}

export type Trend = ReturnType<typeof trendOf>

function titleOf(
  measure: Measure,
  total: number,
  before: number | undefined,
  period: Period | null
) {
  const change = period && changeOf(total, before)
  const compared = versus(change, period?.days ?? 0, measure.isLevel ? LEVEL : undefined)
  return measure.isLevel
    ? `${capital(measure.word)}: ${measure.format(total)}${compared}`
    : `${saidMeasure(measure, total)}${compared}`
}

/** Which value comes first. */
function lead({ measure, split }: TrendInput, [first]: Line[], total: number) {
  if (!split || !first) return ''
  const share = percent(first.total / total)
  if (measure.adds === 'never')
    return `${capital(first.name)} is the highest, with ${measure.format(first.total)}.`
  if (split.name !== 'event_name') return `${capital(first.name)} comes first, with ${share}.`
  return measure.adds === 'maybe'
    ? `${first.name} was done by ${share} of them.`
    : `${first.name} makes ${share} of them.`
}

/** The unit that gained the most on the one before. Both have to be whole. */
function jumpOf(all: number[], open: { first: boolean; last: boolean }, unit: Granularity) {
  if (unit === 'hour' || unit === 'day') return undefined // the night, the weekend
  let best: { at: number; size: number } | undefined
  const last = all.length - (open.last ? 1 : 0)
  for (let at = open.first ? 2 : 1; at < last; at++) {
    const size = changeOf(all[at], all[at - 1]) ?? 0
    if (size > BIG && size > (best?.size ?? 0)) best = { at, size }
  }
  return best
}

const rise = (label: string, size: number, unit: Granularity) =>
  `The biggest jump is ${unit === 'week' ? 'the' : 'in'} ${label}: +${percent(size)}.`

function layersOf(series: Line[], order: string[]): Line[] {
  const main = series.slice(0, series.length > LAYERS ? LAYERS - 1 : LAYERS)
  const others = series.slice(main.length)
  const rank = ({ name }: Line) => (order.includes(name) ? order.indexOf(name) : Infinity)
  main.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)))
  if (!others.length) return main
  return [
    ...main,
    {
      name: `${others.length} others`,
      values: others[0].values.map((_, i) => sum(others.map(({ values }) => values[i]))),
      total: sum(others.map(({ total }) => total)),
      change: null,
      isOthers: true,
    },
  ]
}
