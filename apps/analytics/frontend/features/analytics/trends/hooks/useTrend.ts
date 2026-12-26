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

/** The measure over the whole period. */
async function askTotal(asked: Asked, measure: Measure) {
  const { data } = await ask(asked, measure, [])
  return Number(data[0]?.[measure.column] ?? 0)
}

/** The answer to the question of the page, with the period before. */
export function useTrend(measure: Measure, split: Property | null) {
  const { unit, period } = useScope()
  const { now, before } = useCompared(
    'trend',
    [measure.value, split?.name, unit],
    async (asked) => {
      const column = COLUMN[unit]
      const isApart = split && measure.adds !== 'always'
      const [total, parts, whole, totals] = await Promise.all([
        askTotal(asked, measure),
        ask(asked, measure, split ? [column, split.name] : [column]),
        isApart ? ask(asked, measure, [column]) : undefined,
        isApart ? ask(asked, measure, [split.name]) : undefined,
      ])
      return {
        // The question goes with its answer: the page may already be asking the next one.
        measure,
        split,
        unit,
        period,
        total,
        parts: parts.data,
        whole: whole?.data,
        totals: totals?.data,
        sql: mainSql(parts.sql),
      }
    },
    (asked) => askTotal(asked, measure)
  )
  const shown = now.data
  usePaint(split) // the colours of the next answer, while this one is on screen
  const paint = usePaint(shown ? shown.split : split)
  const trend = useMemo(() => shown && trendOf({ ...shown, before, now: clock() }), [shown, before])
  return { query: now, shown, trend, paint }
}

export type Shown = NonNullable<ReturnType<typeof useTrend>['shown']>
