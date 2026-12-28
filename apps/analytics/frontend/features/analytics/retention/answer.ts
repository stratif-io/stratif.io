import { count, percent, type CurvesProps } from '@stratif-io/design-system'
import { bucketAfter, bucketNames, bucketOf } from '@/lib/buckets'
import { mean, sum } from '@/lib/numbers'
import { daysIn } from '@/lib/people'
import { capital, people } from '@/lib/words'
import type { RetentionCohort, Stitch } from '@/types'
import { isLong, type Unit } from './units'

/** People who arrived together, and how many of them came back in unit 1, 2, 3… */
interface Arrival {
  start: string
  size: number
  back: (number | null)[]
}

type Names = ReturnType<typeof bucketNames>

/** Rows that are not like the others, and how much more people come back there. */
interface Odd {
  from: number
  /** The row after the last one. */
  to: number
  gain: number
}

/** The sentence that answers, and the curves that show it. */
interface Said {
  title: string
  detail?: string
  heading: string
  sets: CurvesProps['sets']
  /** The first day from which it is not like before. */
  since?: string
  /** The first day of the last row like this, when it is over. */
  last?: string
  /** The first day of the only row that is not like the others. */
  alone?: string
}

const FAR = 30 // the server follows days further than anybody reads
const SIDE = 3 // rows to compare with
const FEW = 6 // rows that are apart, at most, when the next ones are like before
const EARLY = [1, 2, 3, 4] // the units where a change shows
const BIG = 0.05
const ENOUGH = 5 // people who come back: with less, one more looks like a change
// What each cut has to explain, in squares of standard errors. High: among many places to cut,
// chance alone makes one look good. It takes two cuts to leave a few rows out.
const CUT = 3 ** 2

/** Who comes back, and who does it more or less than the others. */
export function retentionOf(cohorts: RetentionCohort[], unit: Unit) {
  const arrivals = [...cohorts].reverse().map((row): Arrival => ({
    start: bucketOf(row.cohort_date, unit),
    size: row.cohort_size,
    back: row.people_series.slice(1, FAR + 1),
  }))
  const names = bucketNames(
    arrivals.map(({ start }) => start),
    unit
  )
  const units = Math.max(0, ...arrivals.map(({ back }) => back.filter(isOver).length))
  const odd = oddOf(arrivals)
  const said = odd ? sayOdd(arrivals, odd, names, unit) : say(arrivals, unit)
  return {
    /** The first day of each row. */
    starts: arrivals.map(({ start }) => start),
    rows: arrivals.map(({ size, back }, k) => ({
      label: names.ticks[k],
      size,
      shares: back.slice(0, units).map((n) => n && n / size),
    })),
    /** The first row that is not like the others, or -1. */
    turn: odd?.from ?? -1,
    example: exampleOf(arrivals, names, unit),
    isNobody: isNobody(arrivals),
    since: undefined,
    last: undefined,
    alone: undefined,
    ...said,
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

/** How much more of some people come back than of others, and how many standard errors it makes. */
function gapOf(some: Arrival[], others: Arrival[]) {
  const gaps = EARLY.flatMap((unit) => {
    const [a, b] = [lived(others, unit), lived(some, unit)]
    if (a.share === null || b.share === null) return []
    const both = (a.all * a.share + b.all * b.share) / (a.all + b.all)
    if (both * Math.min(a.all, b.all) < ENOUGH) return []
    const gain = b.share - a.share
    const error = Math.sqrt(both * (1 - both) * (1 / a.all + 1 / b.all))
    return [{ gain, errors: gain && gain / error }]
  })
  return {
    gain: mean(gaps.map(({ gain }) => gain)),
    errors: mean(gaps.map(({ errors }) => errors)),
  }
}

/**
 * Where to cut, so that chance explains the least how people differ from the others: before all the
 * rows since one, or on both sides of a few of them when those who arrived next are like before.
 */
function oddOf(rows: Arrival[]): Odd | undefined {
  const cut = bestCut(rows)
  if (!cut) return undefined
  // What changes little by little differs most in its middle: it starts with the first of the rows
  // just before that already differ, each one alone, from all those that came earlier.
  let { from } = cut
  while (from > SIDE) {
    const { gain, errors } = gapOf(rows.slice(from - 1, from), rows.slice(0, from - 1))
    if (gain * cut.gain < 0 || Math.abs(gain) <= BIG || errors ** 2 <= CUT) break
    from--
  }
  return { ...cut, from }
}

function bestCut(rows: Arrival[]): Odd | undefined {
  const all = rows.length
  const since = rows
    .map((_, from) => ({ from, to: all }))
    .slice(SIDE, Math.max(SIDE, all - SIDE + 1))
  const few = rows.flatMap((_, from) =>
    Array.from({ length: Math.min(FEW, all - from) }, (_, more) => ({ from, to: from + 1 + more }))
  )
  return [...since, ...few]
    .flatMap(({ from, to }) => {
      const others = [...rows.slice(0, from), ...rows.slice(to)]
      if (known(others, 1).length < SIDE) return []
      const { gain, errors } = gapOf(rows.slice(from, to), others)
      const score = errors ** 2 - CUT * (to < all ? 2 : 1)
      return Math.abs(gain) > BIG && score > 0 ? [{ from, to, gain, score }] : []
    })
    .sort((a, b) => b.score - a.score)[0]
}

/** One row alone does not make a curve, unless there is only one. */
function curveOf(rows: Arrival[]): number[] {
  const shares: number[] = []
  while (known(rows, shares.length + 1).length >= Math.min(2, rows.length))
    shares.push(share(rows, shares.length + 1)!)
  return shares
}

const later = (units: number, unit: Unit) =>
  units === 1 ? `A ${unit} later` : `${['Two', 'Three', 'Four'][units - 2]} ${unit}s later`

function say(rows: Arrival[], unit: Unit): Said {
  const first = share(rows, 1)
  const all: Pick<Said, 'heading' | 'sets'> = {
    heading: `${capital(unit)} after ${unit}`,
    sets: rows.length ? [{ name: 'all of them', kind: 'since', shares: curveOf(rows) }] : [],
  }
  if (first === null)
    return {
      ...all,
      title: 'It is too early to tell',
      detail: `The ${unit} after they arrived is not over yet.`,
    }
  if (isNobody(rows))
    return {
      ...all,
      title: `Nobody comes back the ${unit} after they arrive`,
      detail: isLong(unit)
        ? 'Some tools, like Umami, give everybody a new identity each month.'
        : undefined,
    }
  const last = furthest((units) => known(rows, units).length > 0)
  return {
    ...all,
    title: `${percent(first)} of people come back the ${unit} after they arrive`,
    detail:
      last > 1
        ? `${later(last, unit)}, ${percent(share(rows, last)!)} of them are here again.`
        : undefined,
  }
}

/** Some rows and the others, in one sentence and in two curves. */
function sayOdd(rows: Arrival[], { from, to, gain }: Odd, names: Names, unit: Unit): Said {
  const { labels, ticks } = names
  const some = known(rows.slice(from, to), 1)
  const others = [...rows.slice(0, from), ...rows.slice(to)]
  const isAlone = some.length === 1
  const goesOn = !isAlone && !known(rows.slice(to), 1).length
  const more = gain > 0 ? 'more' : 'less'
  const least = Math.min(2, some.length)
  const last = furthest((units) => {
    const [here, there] = [share(some, units), share(others, units)]
    if (here === null || there === null || known(some, units).length < least) return false
    return Math.sign(gain) * (here - there) > BIG
  })
  const [here, against] = [some, others].map((people) => percent(share(people, last)!))
  const { start } = rows[from]
  const sets = (before: string, since: string): Said['sets'] => [
    { name: before, kind: 'before', shares: curveOf(others) },
    { name: since, kind: 'since', shares: curveOf(some) },
  ]
  if (goesOn)
    return {
      title: `People who arrived since ${(unit === 'week' ? ticks : labels)[from]} come back ${more}`,
      detail: `${later(last, unit)}, ${here} of them are here again, against ${against} of those who arrived before.`,
      heading: 'Before and since',
      sets: sets('before', `since ${ticks[from]}`),
      since: start,
    }
  const end = from + some.length - 1
  return {
    title: `People who arrived ${during(from, end, names, unit)} came back ${more}`,
    detail: `${later(last, unit)}, ${here} of them were here again, against ${against} of the others.`,
    heading: 'These people, and the others',
    sets: sets('the others', isAlone ? ticks[from] : `${ticks[from]} to ${ticks[end]}`),
    ...(isAlone ? { alone: start } : { since: start, last: rows[end].start }),
  }
}

/** "in September", "on Dec 4", "in the week of Nov 2", "between July and September". */
function during(from: number, to: number, { labels, ticks }: Names, unit: Unit) {
  if (from === to)
    return `${unit === 'day' ? 'on' : unit === 'week' ? 'in the' : 'in'} ${labels[from]}`
  if (unit === 'week') return `between the weeks of ${ticks[from]} and ${ticks[to]}`
  return `between ${labels[from]} and ${labels[to]}`
}

/** One row of the table, in full. */
function exampleOf(rows: Arrival[], names: Names, unit: Unit) {
  const units = known(rows, 2).length ? 2 : 1
  const row = known(rows, units).at(-1)
  if (!row) return undefined
  const { size, back } = row
  const at = rows.indexOf(row)
  const n = back[units - 1]!
  return [
    `${people(size)} arrived ${during(at, at, names, unit)}.`,
    `${later(units, unit)}, ${count(n)} of them came back: ${percent(n / size)}.`,
    `A ${unit} that is not over stays empty.`,
  ].join(' ')
}
