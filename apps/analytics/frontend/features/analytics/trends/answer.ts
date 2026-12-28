import { count, percent, type IconName } from '@stratif-io/design-system'
import {
  COLUMN,
  bucketNames,
  bucketOf,
  buckets,
  cutEnds,
  filled,
  openEnds,
  partOf,
} from '@/lib/buckets'
import { allOf, isMissing, valueName, withArticle, type Property } from '@/lib/conditions'
import { iconOf } from '@/lib/icons'
import { sum } from '@/lib/numbers'
import type { Period } from '@/lib/period'
import { capital, changeOf, onlyTop, versus } from '@/lib/words'
import type { Granularity } from '@/types'
import { saidMeasure, type Measure } from './measures'
import { jumpOf, movedOf, outlierOf } from './news'

type Row = Record<string, unknown>

export interface TrendInput {
  measure: Measure
  /** Which property separates the parts, if any. */
  split: Property | null
  unit: Granularity
  period: Period | null
  now: Date
  /** One row per unit and value. */
  parts: Row[]
  /** One row per unit, and one per value, when the parts do not add up by themselves. */
  whole?: Row[]
  totals?: Row[]
  total?: number
  /** The same total, one period earlier. */
  before?: number | null
}

/** One value of the split. */
export interface Line {
  name: string
  /** What the warehouse calls it. Nothing when it says nothing, or when it has several words. */
  value?: string
  icon?: IconName
  /** `null` where there was nothing to average. */
  values: (number | null)[]
  total: number
}

/** The same, for what only counts sizes. */
export const numbersIn = (values: (number | null)[]) => values.map((value) => value ?? 0)

const CLOSE = 0.01
const LEVEL = { up: 'higher', down: 'lower', same: 'the same' }

/** What the server says about a measure over time, ready to be drawn and to be said. */
export function trendOf(input: TrendInput) {
  const { measure, split, unit, period, now, parts } = input
  const isAverage = measure.adds === 'never' && measure.isLevel
  const number = (row: Row) => Number(row[measure.column] ?? 0)
  const nameOf = (row: Row) => (split ? valueName(split, row[split.name]) : '')

  // Every unit of the period, and any other that the server may know.
  const known = [...new Set(parts.map((row) => bucketOf(row[COLUMN[unit]], unit)))].sort()
  const names = period
    ? [...new Set([...buckets(period, unit), ...known])].sort()
    : filled(known, unit)
  const { labels, ticks } = bucketNames(names, unit)
  const open = period ? cutEnds(period, unit, now) : openEnds(names, unit, now)

  const at = new Map(names.map((name, i) => [name, i]))
  // Nothing makes a count of zero, and no average.
  const nothing = isAverage ? null : 0
  const fill = (rows: Row[]) => {
    const values = names.map((): number | null => nothing)
    for (const row of rows) {
      const i = at.get(bucketOf(row[COLUMN[unit]], unit))!
      if ((row[measure.column] ?? nothing) !== null) values[i] = (values[i] ?? 0) + number(row)
    }
    return values
  }
  const byName = new Map<string, Row[]>()
  for (const row of parts) {
    const name = nameOf(row)
    if (!byName.has(name)) byName.set(name, [])
    byName.get(name)!.push(row)
  }
  const totalOf = new Map(input.totals?.map((row) => [nameOf(row), number(row)]))
  const series = [...byName]
    .map(([name, rows]): Line => {
      const values = fill(rows)
      const [said, ...others] = new Set(split ? rows.map((row) => row[split.name]) : [])
      return {
        name,
        value: others.length || isMissing(said) ? undefined : String(said),
        icon: split ? iconOf(split, said) : undefined,
        values,
        total: totalOf.get(name) ?? sum(numbersIn(values)),
      }
    })
    .filter((line) => line.total)
    .sort((a, b) => b.total - a.total)

  const added = names.map((_, i) => sum(series.map(({ values }) => values[i] ?? 0)))
  const all = split && !input.whole ? added : fill(input.whole ?? parts)
  const sizes = numbersIn(all)
  const total = input.total ?? sum(sizes)
  const addsUp = sizes.every((value, i) => Math.abs(added[i] - value) <= CLOSE * value)
  const apart = !(measure.adds === 'always' || (measure.adds === 'maybe' && addsUp))
  // An average has no size, and neither has a number under zero.
  const hasSizes =
    !isAverage && series.every(({ values }) => numbersIn(values).every((value) => value >= 0))

  const whole = [...names.keys()]
    .slice(open.first ? 1 : 0, open.last ? -1 : undefined)
    .filter((i) => all[i] !== null)
  const isRough = unit === 'hour' || unit === 'day' // the night, the weekend
  const isCompared = Boolean(split) && series.length > 1
  const isSplit = isCompared && hasSizes
  const numbers = {
    series: series.map(({ name, values }) => ({ name, values: numbersIn(values) })),
    all: sizes,
    whole,
    isCount: !measure.isLevel,
  }
  const outlier = isSplit ? outlierOf(numbers) : undefined
  const jump = outlier || isRough ? undefined : jumpOf(numbers)
  const moved = isSplit ? movedOf(numbers) : undefined

  const things = `of the ${measure.word}`
  const said = totalSaid(measure, total, input.before, period)
  const first = isCompared && series[0]
  return {
    names,
    labels,
    ticks,
    open,
    /** What to say of a unit that is not whole. */
    partly: names.map((name) => partOf(name, period, unit, now)),
    series,
    all,
    total,
    /** The parts overlap: nobody can add them up. */
    apart,
    /** Each number is a size, that can be drawn as one. */
    hasSizes,
    /** The one thing to look at: a unit of the whole, or of one value. */
    mark: outlier
      ? { at: outlier.at, name: outlier.name, text: measure.format(outlier.value) }
      : jump && { at: jump.at, text: `+${percent(jump.size)} in one ${unit}` },
    title: isSplit ? winner(input, series, total, apart) : said,
    detail: [
      isSplit
        ? `${said}.`
        : first &&
          `${opening(split, first.name)} is the highest, with ${measure.format(first.total)}.`,
      outlier &&
        `${opening(split, outlier.name)} stands out ${when(labels[outlier.at], unit)}: ${saidMeasure(measure, outlier.value)}, against ${measure.format(outlier.usual)} ${unit === 'day' ? 'on' : 'in'} a usual ${unit}.`,
      jump && `There is a jump ${when(labels[jump.at], unit)}: +${percent(jump.size)}.`,
      moved &&
        `${opening(split, moved.name)} went from ${percent(moved.from)} ${things} in the first ${moved.units} ${unit}s to ${percent(moved.to)} in the last ${moved.units}.`,
    ]
      .filter(Boolean)
      .join(' '),
  }
}

export type Trend = ReturnType<typeof trendOf>

/** How many values have a place. A pivot is better at more, and rings put the others together. */
export const MOST = { columns: 20, charts: 12 }

/** What the page does not show of this trend, if anything. */
export function leftOut({ series, hasSizes }: Trend, view: string | null) {
  if (view === 'table') return onlyTop(MOST.columns, series.length)
  return view !== 'sql' && !hasSizes && onlyTop(MOST.charts, series.length)
}

/** A value at the start of a sentence. The name of an event stays as it is. */
function opening(split: Property | null, name: string) {
  const said = withArticle(name)
  return split?.name !== 'event_name' && /^(the .+|[\p{Ll} ]+)$/u.test(said) ? capital(said) : name
}

const when = (label: string, unit: Granularity) =>
  `${unit === 'hour' || unit === 'day' ? 'on' : unit === 'week' ? 'in the' : 'in'} ${label}`

function totalSaid(
  measure: Measure,
  total: number,
  before: number | null | undefined,
  period: Period | null
) {
  const change = period && changeOf(total, before)
  const compared = versus(change, period?.days ?? 0, measure.isLevel ? LEVEL : undefined)
  return measure.isLevel
    ? `${capital(measure.word)}: ${measure.format(total)}${compared}`
    : `${saidMeasure(measure, total)}${compared}`
}

const NECK = 0.1 // of the first one
const FEW = 0.3
const MANY = 10

/** Who comes first. */
function winner({ measure, split }: TrendInput, series: Line[], total: number, apart: boolean) {
  const [first, second] = series
  const share = percent(first.total / total)
  const name = opening(split, first.name)
  const isEvent = split!.name === 'event_name'
  if (!apart && first.total > total / 2)
    return `Mostly ${withArticle(first.name)}: ${share} of the ${measure.word}`
  // Close to each other, and never more than five points apart.
  if (second && first.total - second.total < NECK * Math.min(first.total, total / 2))
    return `${name} and ${withArticle(second.name)} are neck and neck: ${share} and ${percent(second.total / total)}`
  if (series.length > MANY && first.total < FEW * total)
    return `No clear winner among ${allOf(split!.label).replace('all', `${count(series.length)}${isEvent ? ' different' : ''}`)}: ${withArticle(first.name)} comes first, with ${share}`
  const how = isEvent && measure.adds === 'maybe' ? 'done by' : 'with'
  return `${name} comes first, ${how} ${share} of the ${measure.word}`
}
