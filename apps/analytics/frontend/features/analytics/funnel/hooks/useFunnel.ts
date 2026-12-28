import { useMemo } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { EVENT } from '@/features/question/hooks/useWarehouse'
import { fetchPathFunnel } from '@/lib/api'
import { withCondition } from '@/lib/conditions'
import { byEnd, clock } from '@/lib/period'
import { funnelOf } from '../answer'
import { wordsOf, type Step } from '../steps'

/**
 * How many people did each step, in this order, and how many of each group with a property to
 * separate them. `search` is what the steps wait for.
 */
export function useFunnel(steps: Step[] | undefined, search: UseQueryResult, by?: string) {
  const { asked, period } = useScope()
  // To keep a single event would empty the other steps.
  const about = { ...asked, filters: withCondition(asked.filters, EVENT, []) }
  const query = useAnswer(
    'funnel',
    [steps, by],
    async (question) => {
      const querySnippet = steps!.map(({ name }) => name).join(', then ')
      const { sql, ...answer } = await fetchPathFunnel(
        { ...question, ...wordsOf(steps!), by },
        { meta: { cardName: 'Funnel', querySnippet } }
      )
      // The question goes with its answer: the page may already be asking the next one.
      return { ...answer, by, period, sql: [sql ?? []].flat()[0] } // the others count the last step again
    },
    steps && steps.length > 1 ? about : null
  )
  const shown = query.data
  const funnel = useMemo(
    () => shown && funnelOf(shown.data, shown.period ? byEnd(shown.period.to, clock()) : ''),
    [shown]
  )
  return { query: steps ? query : search, sql: shown?.sql, funnel, shown }
}

export type Shown = ReturnType<typeof useFunnel>['shown']
