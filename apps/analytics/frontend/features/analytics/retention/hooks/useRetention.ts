import { useMemo } from 'react'
import { mainSql, useAnswer } from '@/features/question/hooks/useAnswer'
import { fetchRetention } from '@/lib/api'
import { retentionOf } from '../answer'
import type { Unit } from '../units'

/** Who came back, day after day, week after week… */
export function useRetention(unit: Unit) {
  const query = useAnswer('retention', [unit], async (asked) => {
    const { data, sql } = await fetchRetention(
      { ...asked, granularity: unit },
      { meta: { cardName: 'Retention', querySnippet: `who came back each ${unit}` } }
    )
    return { data, unit, sql: mainSql(sql) }
  })
  const shown = query.data
  const retention = useMemo(() => shown && retentionOf(shown.data, shown.unit), [shown])
  return { query, shown, retention }
}
