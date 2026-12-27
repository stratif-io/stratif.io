import { count, type IconName } from '@stratif-io/design-system'
import { COLUMN, bucketNames, bucketOf, buckets, bucketsBetween, partOf } from '@/lib/buckets'
import { valueName, type Property } from '@/lib/conditions'
import { iconOf } from '@/lib/icons'
import type { Period } from '@/lib/period'
import { capital, listed } from '@/lib/words'
import type { Granularity } from '@/types'
import { saidMeasure, type Measure } from '../trends/measures'

type Row = Record<string, unknown>
/** What a cell holds: nothing, when nobody knows. */
type Cell = number | null

/** What the server is asked for, the highest first. */
export const MOST = { rows: 5000, columns: 50, cells: 10_000 }

export interface PivotInput {
  /** Nothing for all the time there is. */
  period: Period | null
  now: Date
  measures: Measure[]
  rows: Property[]
  columns: Property[]
  /** The measures of everything there is. */
  total: Row
  byRow: Row[]
  byColumn: Row[]
  /** Those of each row in each column. */
  cells: Row[]
}

export interface Head {
  key: string
  name: string
  icon?: IconName
  /** Several numbers of the same column. */
  group?: string
  /** What a number is. The others are the name of a row. */
  measure?: Measure
}

export interface Line {
  names: string[]
  icons: (IconName | undefined)[]
  /** The same, to put them in order. */
  ranks: (string | number)[]
  numbers: Cell[]
}

const UNITS = Object.fromEntries(
  Object.entries(COLUMN).map(([unit, name]) => [name, unit as Granularity])
)

/** When a value takes place. Most of them do not. */
function timeOf({ name }: Property, value: unknown): string | number | null {
  if (name in UNITS) return bucketOf(value, UNITS[name])
  if (name === 'day_of_week') return (Number(value) + 6) % 7 // a week starts on Monday
  return name === 'hour' ? Number(value) : null
}

const compare = (a: string | number, b: string | number) =>
  typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))

/** Values that take place at some time follow each other. The others stay as they are. */
function inTime(rows: Row[], [first]: Property[], isLastFirst = false): Row[] {
  if (!first || timeOf(first, 0) === null) return rows
  const way = isLastFirst && first.name in UNITS ? -1 : 1
  const time = (row: Row) => timeOf(first, row[first.name])!
  return [...rows].sort((a, b) => way * compare(time(a), time(b)))
}

/**
 * With the days when nothing happened, which the server does not give. As they are when the table
 * cannot hold them all: a day that is not there may only be too small.
 */
function whole(
  rows: Row[],
  [first, ...others]: Property[],
  { period, measures }: Pick<PivotInput, 'period' | 'measures'>,
  most: number
): Row[] {
  const unit = first && UNITS[first.name]
  if (!unit || others.length > 0 || rows.length === 0 || rows.length >= most) return rows
  const known = rows.map((row) => bucketOf(row[first.name], unit)).sort()
  const all = period ? buckets(period, unit) : bucketsBetween(known[0], known.at(-1)!, unit)
  if (all.length > most) return rows
  const nothing = Object.fromEntries(
    measures.map(({ column, isLevel }) => [column, isLevel ? null : 0])
  )
  const missing = all.filter((bucket) => !known.includes(bucket))
  return [...rows, ...missing.map((bucket) => ({ ...nothing, [first.name]: bucket }))]
}

/** How people read the values of these properties. */
function readerOf(rows: Row[], properties: Property[], { period, now }: PivotInput) {
  const readers = properties.map((property) => {
    const { name } = property
    if (!(name in UNITS)) return (value: unknown) => valueName(property, value)
    const dates = [...new Set(rows.map((row) => bucketOf(row[name], UNITS[name])))]
    const { labels, ticks } = bucketNames(dates, UNITS[name])
    // An axis goes from one hour to the next. Here nobody sees where a day ends.
    const isOneDay = new Set(dates.map((date) => date.slice(0, 10))).size === 1
    const names = UNITS[name] === 'hour' && !isOneDay ? labels : ticks
    const said = new Map(
      dates.map((date, i) => {
        const part = partOf(date, period, UNITS[name], now)
        return [date, part ? `${names[i]} ${part}` : names[i]]
      })
    )
    return (value: unknown) => said.get(bucketOf(value, UNITS[name]))!
  })
  return (row: Row) => properties.map(({ name }, i) => readers[i](row[name]))
}

const iconsOf = (row: Row, properties: Property[]) =>
  properties.map((property) => iconOf(property, row[property.name]))

/** The row that comes first when a number puts them in order, and how many have the same one. */
function saidFirst(
  way: 'top' | 'lowest',
  kind: string,
  name: string,
  number: string,
  same: number
) {
  const place = way === 'top' ? 'highest' : way
  const which = same > 1 ? `One of the ${count(same)} ${place}` : `The ${way} ${kind}`
  return `${which} is ${name}, with ${number}.`
}

/** The numbers of a pivot, in a table and in a sentence. */
export function pivotOf(input: PivotInput) {
  const { measures, rows, columns, total, byRow, byColumn, cells } = input
  const isCut = cells.length >= MOST.cells
  const down = whole(byRow, rows, input, MOST.rows)

  /** An event that never happened counts for 0, but nobody knows its price. */
  const numbersOf = (row: Row | undefined): Cell[] =>
    measures.map(({ column, isLevel }) => {
      if (!row) return isLevel || isCut ? null : 0
      return row[column] === null || row[column] === undefined ? null : Number(row[column])
    })

  const placeOf = (properties: Property[], row: Row) =>
    JSON.stringify(properties.map(({ name }) => row[name]))
  const across = inTime(whole(byColumn, columns, input, MOST.columns), columns)
  const cellAt = new Map(
    cells.map((row) => [placeOf(rows, row) + placeOf(columns, row), numbersOf(row)])
  )
  const missing = numbersOf(undefined)

  const namesOf = readerOf(down, rows, input)
  const lines = inTime(down, rows, true).map((row): Line => {
    const names = namesOf(row)
    return {
      names,
      icons: iconsOf(row, rows),
      ranks: rows.map((property, i) => timeOf(property, row[property.name]) ?? names[i]),
      numbers: [
        ...numbersOf(row),
        ...across.flatMap(
          (column) => cellAt.get(placeOf(rows, row) + placeOf(columns, column)) ?? missing
        ),
      ],
    }
  })

  const titlesOf = readerOf(across, columns, input)
  const groups = [
    { key: '', name: 'All', icon: undefined },
    ...across.map((column) => ({
      key: `${columns.map(({ name }) => column[name]).join(' ')} `,
      name: titlesOf(column).join(', '),
      icon: columns.length === 1 ? iconsOf(column, columns)[0] : undefined,
    })),
  ]
  const heads: Head[] = [
    ...rows.map(({ name, label }) => ({ key: name, name: capital(label) })),
    ...groups.flatMap(({ key, name, icon }) =>
      measures.map((measure) => {
        const head = { key: key + measure.value, name: capital(measure.word), measure }
        if (columns.length === 0) return head
        return measures.length > 1 ? { ...head, group: name, icon } : { ...head, name, icon }
      })
    ),
  ]

  const [measure] = measures
  const [top] = byRow
  const kind = listed(rows.map(({ label }) => label))
  const same = byRow.filter((row) => row[measure.column] === top[measure.column]).length
  // With the same number everywhere, none of them comes first.
  const isComparable = byRow.length > same && top[measure.column] !== null
  return {
    title: capital(
      measures
        .slice(0, 2)
        .filter(({ column }) => total[column] !== null)
        .map((one) => saidMeasure(one, Number(total[one.column])))
        .join(' and ')
    ),
    /** What a row is: "country and device". */
    kind,
    /** The first row, by the first measure. */
    top: isComparable
      ? saidFirst(
          'top',
          kind,
          namesOf(top).join(', '),
          saidMeasure(measure, Number(top[measure.column])),
          same
        )
      : '',
    /** What is not here. */
    left: [
      byRow.length >= MOST.rows && `Only the top ${count(MOST.rows)} are here.`,
      byColumn.length >= MOST.columns && `Only the top ${MOST.columns} columns are here.`,
      isCut && 'The smallest numbers are left out.',
    ]
      .filter(Boolean)
      .join(' '),
    isEmpty: Number(total.count_events) === 0,
    heads,
    total: [...numbersOf(total), ...across.flatMap(numbersOf)],
    lines,
  }
}

export type Pivot = ReturnType<typeof pivotOf>

/**
 * The lines by one of the columns, "week", or "-week" for the last one first, and the sentence
 * that goes with them.
 */
export function arranged({ heads, lines, kind, top, left }: Pivot, word: string | null) {
  const detailOf = (first: string) => [first, left].filter(Boolean).join(' ')
  const at = heads.findIndex(({ key }) => key === word?.replace(/^-/, ''))
  if (at < 0) return { lines, detail: detailOf(top) }

  const way = word!.startsWith('-') ? -1 : 1
  const valueOf = ({ ranks, numbers }: Line) => [...ranks, ...numbers][at]
  const sorted = [...lines].sort((a, b) => {
    const [x, y] = [valueOf(a), valueOf(b)]
    // What nobody knows comes last, both ways.
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return way * compare(x, y)
  })

  const { key, name, group = name, measure } = heads[at]
  const first = sorted.length > 0 ? valueOf(sorted[0]) : null
  // By a name, or among a part of the rows only, the first line is not the highest of them all.
  if (left || !measure || first === null) return { lines: sorted, detail: detailOf(top) }
  const same = sorted.filter((line) => valueOf(line) === first).length
  if (same === sorted.length) return { lines: sorted, detail: '' }
  const place = key === measure.value ? '' : ` for ${group}`
  const number = `${saidMeasure(measure, Number(first))}${place}`
  return {
    lines: sorted,
    detail: saidFirst(way < 0 ? 'top' : 'lowest', kind, sorted[0].names.join(', '), number, same),
  }
}
