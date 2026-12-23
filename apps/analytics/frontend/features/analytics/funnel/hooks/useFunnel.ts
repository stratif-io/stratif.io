import { useMemo } from 'react'
import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { EVENT, useEvents } from '@/features/question/hooks/useWarehouse'
import { fetchPathFunnel } from '@/lib/api'
import { withCondition } from '@/lib/conditions'
import { funnelOf } from '../answer'

/** How many people did each step, in this order. */
export function useFunnel(steps: string[] | undefined) {
  const { asked } = useScope()
  const events = useEvents()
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
  // Without its steps, the funnel is waiting for the events.
  return { query: steps ? query : events, sql: query.data?.sql, funnel }
}
