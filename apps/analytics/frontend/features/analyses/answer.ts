import { average, count, percent, type IconName } from '@stratif-io/design-system'
import { format, parseISO, sub } from 'date-fns'
import { bucketNames } from '@/lib/buckets'
import { valueName, withArticle, type Property } from '@/lib/conditions'
import { iconOf } from '@/lib/icons'
import { daysIn, daysWith } from '@/lib/people'
import { having } from '@/lib/thread'
import type {
  Analysis,
  AnalysisAnswer,
  AnalysisColumn,
  AnalysisValue,
  Behind,
  DateRange,
  Granularity,
} from '@/types'

/** An answer that has something to say, and what it is about. */
export interface Shown extends Required<AnalysisAnswer> {
  unit: Granularity
  /** The property that its rows are the values of. */
  by?: Property
  /** Its question, the way a thread keeps it. */
  asked: Pick<Behind, 'words' | 'unit' | 'filters'>
}

/** What each row is about, as people read it. */
export function subjectsOf({
  columns,
  rows,
  unit,
  by,
}: Shown): { name: string; icon?: IconName }[] {
  const values = rows.map(([value]) => value)
  if (columns[0].kind === 'day')
    return bucketNames(values.map(String), unit).labels.map((name) => ({ name }))
  return values.map((value) =>
    by ? { name: valueName(by, value), icon: iconOf(by, value) } : { name: String(value) }
  )
}

/** A sentence of the server, which knows the countries and the browsers by their codes. */
export function said(sentence: string, { rows, by }: Shown): string {
  if (!by) return sentence
  const values = rows
    .map(([value]) => value)
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => b.length - a.length) // "edge-chromium" is not "edge"
  // "with country FR" is "in France".
  const being = (value: string) => `with ${by.name.replace(/_/g, ' ')} ${value}`
  const told = values.find((value) => sentence.includes(being(value)))
  if (told) return sentence.replace(being(told), () => having(by, told))

  const codes = values.filter((value) => valueName(by, value) !== value)
  if (codes.length === 0) return sentence
  return sentence.replace(new RegExp(`\\b(${codes.join('|')})\\b`, 'g'), (code) =>
    withArticle(valueName(by, code))
  )
}

/** A number as people read it. */
export function written(value: AnalysisValue, kind: AnalysisColumn['kind']): string {
  if (value === null) return '–'
  if (kind === 'percent') return percent(Number(value))
  if (kind === 'average') return average(Number(value))
  return kind === 'number' ? count(Number(value)).replace('-', '−') : String(value)
}

/** The people behind a number, for a thread. Nobody when they have no words, or no row. */
export function behind(
  { id, people }: Pick<Analysis, 'id' | 'people'>,
  { columns, rows, has_rest: hasRest, asked }: Shown,
  row: number,
  column: number
): Behind | null {
  const { name } = columns[column]
  const isRest = hasRest && row === rows.length - 1
  if (!people[name] || !rows[row][column] || isRest) return null
  return { analysis: id, count: name, row: rows[row][0] as string | null, ...asked }
}

const ONE = {
  hour: { hours: 1 },
  day: { days: 1 },
  week: { weeks: 1 },
  month: { months: 1 },
  quarter: { months: 3 },
  year: { years: 1 },
}

/**
 * The days that a thread needs to find the people of a number. A week counts whole, even where the
 * period cuts it, and those who are gone from it came the week before: their number is negative.
 */
export function daysOf(
  { columns, rows, unit }: Shown,
  row: number,
  column: number,
  range: DateRange,
  now: Date
): DateRange {
  if (columns[0].kind !== 'day') return range
  const { from, to } = daysIn(String(rows[row][0]), unit, null)
  const isGone = Number(rows[row][column]) < 0
  const first = isGone ? format(sub(parseISO(from), ONE[unit]), 'yyyy-MM-dd') : from
  return daysWith(range, first, to, now)
}
