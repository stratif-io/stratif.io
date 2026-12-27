import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { mainSql, useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { TIMES, usePivotOptions, useProperties } from '@/features/question/hooks/useWarehouse'
import { fetchPivot } from '@/lib/api'
import { COLUMN } from '@/lib/buckets'
import { propertyNamed, type Property } from '@/lib/conditions'
import { clock } from '@/lib/period'
import { EVENTS, measureNamed, measuresOf } from '../../trends/measures'
import { MOST, pivotOf } from '../answer'
import { readPivot } from '../question'

const UNITS = Object.entries(COLUMN).map(([label, name]): Property => ({
  name,
  label,
  category: 'time',
}))

/** What the question asks for, and everything else that it could. */
export function usePivotWords() {
  const [address] = useSearchParams()
  const { unit } = useScope()
  const { data: options } = usePivotOptions()
  const properties = useProperties()
  return useMemo(() => {
    const measures = measuresOf(options?.numeric_dimensions ?? [], properties)
    const dimensions = [...UNITS, ...TIMES, ...properties]
    const named = (names: ReturnType<typeof readPivot>) => ({
      measures: names.measures.map((name) => measureNamed(name, measures)),
      rows: names.rows.map((name) => propertyNamed(name, dimensions)),
      columns: names.columns.map((name) => propertyNamed(name, dimensions)),
    })
    const names = readPivot(address, unit)
    return { names, named, measures, dimensions }
  }, [address, unit, options, properties])
}

/** The numbers of each row and of each column, and of all of them together. */
export function usePivot({ names, named }: ReturnType<typeof usePivotWords>) {
  const { period } = useScope()
  const query = useAnswer('pivot', [names], async (asked) => {
    const ask = async (dimensions: string[], limit?: number, measures = names.measures) => {
      const { data, sql } = await fetchPivot(
        { ...asked, row_dimensions: dimensions, measures, limit },
        { meta: { cardName: 'Pivot', querySnippet: [...measures, ...dimensions].join(', ') } }
      )
      return { data, sql }
    }
    const { rows, columns, measures } = names
    const nothing = { data: [], sql: undefined }
    const [total, byRow, byColumn, cells] = await Promise.all([
      ask([], undefined, [...new Set([...measures, EVENTS.value])]),
      rows.length ? ask(rows, MOST.rows) : nothing,
      columns.length ? ask(columns, MOST.columns) : nothing,
      rows.length && columns.length ? ask([...rows, ...columns], MOST.cells) : nothing,
    ])
    return {
      // The question goes with its answer: the page may already be asking the next one.
      names,
      period,
      total: total.data[0] ?? {},
      byRow: byRow.data,
      byColumn: byColumn.data,
      cells: cells.data,
      sql: mainSql(cells.sql ?? byRow.sql ?? byColumn.sql ?? total.sql),
    }
  })
  const shown = query.data
  const pivot = useMemo(
    () => shown && pivotOf({ ...shown, ...named(shown.names), now: clock() }),
    [shown, named]
  )
  return { query, shown, pivot }
}
