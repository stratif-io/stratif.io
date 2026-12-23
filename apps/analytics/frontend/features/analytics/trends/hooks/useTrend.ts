import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchPivot } from '@/lib/api'
import { COLUMN } from '@/lib/buckets'
import { propertyNamed, type Property } from '@/lib/conditions'
import { clock } from '@/lib/period'
import { mainSql, useCompared } from '@/features/question/hooks/useAnswer'
import { useScope, type Asked } from '@/features/question/hooks/useScope'
import {
  EVENT,
  TIMES,
  usePaint,
  usePivotOptions,
  useProperties,
} from '@/features/question/hooks/useWarehouse'
import { trendOf } from '../answer'
import { measureNamed, measuresOf, type Measure } from '../measures'

/** What the question counts, and what it separates. */
export function useTrendWords() {
  const [address] = useSearchParams()
  const { data: options } = usePivotOptions()
  const properties = useProperties()

  const measures = useMemo(
    () => measuresOf(options?.numeric_dimensions ?? [], properties),
    [options, properties]
  )
  const splits = useMemo(() => [...properties, ...TIMES], [properties])
  const by = address.get('by') ?? EVENT.name
  const split = useMemo(
    () => (by === 'nothing' ? null : propertyNamed(by, [...splits, EVENT])),
    [by, splits]
  )
  return { measures, measure: measureNamed(address.get('measure'), measures), splits, split }
}

const ask = async (asked: Asked, measure: Measure, columns: string[]) => {
  const { data, sql } = await fetchPivot(
    { ...asked, row_dimensions: columns, measures: [measure.value] },
    { meta: { cardName: 'Trends', querySnippet: [measure.word, ...columns].join(', ') } }
  )
  return { data, sql }
}

/** The measure over the whole period, and for each value when adding the parts up would be wrong. */
async function askTotals(asked: Asked, measure: Measure, split: Property | null) {
  const [total, totals] = await Promise.all([
    ask(asked, measure, []),
    split && measure.adds !== 'always' ? ask(asked, measure, [split.name]) : null,
  ])
  return { total: Number(total.data[0]?.[measure.column] ?? 0), totals: totals?.data ?? [] }
}

/** The answer to the question of the page, with the period before. */
export function useTrend(measure: Measure, split: Property | null) {
  const { unit, period } = useScope()
  const { now, before } = useCompared(
    'trend',
    [measure.value, split?.name, unit],
    async (asked) => {
      const column = COLUMN[unit]
      const [totals, parts, whole] = await Promise.all([
        askTotals(asked, measure, split),
        ask(asked, measure, split ? [column, split.name] : [column]),
        split && measure.adds !== 'always' ? ask(asked, measure, [column]) : undefined,
      ])
      // The question goes with its answer: the page may already be asking the next one.
      const question = { measure, split, unit, period }
      return {
        ...question,
        ...totals,
        parts: parts.data,
        whole: whole?.data,
        sql: mainSql(parts.sql),
      }
    },
    (asked) => askTotals(asked, measure, split)
  )
  const shown = now.data
  usePaint(split) // the colours of the next answer, while this one is on screen
  const { order, paint } = usePaint(shown ? shown.split : split)
  const trend = useMemo(
    () => shown && trendOf({ ...shown, order, before, now: clock() }),
    [shown, order, before]
  )
  return { query: now, shown, trend, paint }
}
