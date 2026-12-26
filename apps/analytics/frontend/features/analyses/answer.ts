import { count, percent, type IconName } from '@stratif-io/design-system'
import { bucketNames } from '@/lib/buckets'
import { valueName, withArticle, type Property } from '@/lib/conditions'
import { iconOf } from '@/lib/icons'
import type { AnalysisAnswer, AnalysisColumn, AnalysisValue, Granularity } from '@/types'

/** An answer that has something to say, and what it is about. */
export interface Shown extends Required<AnalysisAnswer> {
  unit: Granularity
  /** The property that its rows are the values of. */
  by?: Property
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

/** A sentence of the server, which knows the countries by their codes. */
export function said(sentence: string, { rows, by }: Shown): string {
  if (!by) return sentence
  const codes = rows
    .map(([value]) => String(value))
    .filter((value) => /^[A-Z]{2}$/.test(value) && valueName(by, value) !== value)
  return codes.reduce(
    (text, code) =>
      text.replace(new RegExp(`\\b${code}\\b`, 'g'), withArticle(valueName(by, code))),
    sentence
  )
}

/** A number as people read it. */
export function written(value: AnalysisValue, kind: AnalysisColumn['kind']): string {
  if (value === null) return '–'
  if (kind === 'percent') return percent(Number(value))
  return kind === 'number' ? count(Number(value)).replace('-', '−') : String(value)
}
