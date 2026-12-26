import { useMemo } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { EVENT } from '@/features/question/hooks/useWarehouse'
import { fetchPathFunnel } from '@/lib/api'
import { withCondition } from '@/lib/conditions'
import { funnelOf } from '../answer'

/** How many people did each step, in this order. `search` is what the steps wait for. */
export function useFunnel(steps: string[] | undefined, search: UseQueryResult) {
  const { asked } = useScope()
  // To keep a single event would empty the other steps.
  const about = { ...asked, filters: withCondition(asked.filters, EVENT, []) }
  const query = useAnswer(
    'funnel',
    [steps],
    async (question) => {
      const { data, sql } = await fetchPathFunnel(
        { ...question, events: steps! },
        { meta: { cardName: 'Funnel', querySnippet: steps!.join(', then ') } }
      )
      return { data, sql: [sql ?? []].flat()[0] } // the others count the last step again
    },
    steps && steps.length > 1 ? about : null
  )
  const rows = query.data?.data
  const funnel = useMemo(() => rows && funnelOf(rows), [rows])
  return { query: steps ? query : search, sql: query.data?.sql, funnel }
}
