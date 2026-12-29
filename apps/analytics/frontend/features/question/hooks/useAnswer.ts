import { createContext, useContext } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useAnalytics } from '@/lib/analytics'
import { useScope, type Asked } from './useScope'
import { useEarlier } from './useWarehouse'

/** The query behind an answer. When there are several, the last one gave the rows. */
export const mainSql = (sql: string | string[] = []) => [sql].flat().at(-1)

/** False around the bottom of a page, as long as its top waits: the warehouse has a queue. */
export const ItsTurn = createContext(true)

/**
 * Asks the server something about the scope of the page, or about another one. A question that
 * reads its `signal` stops when the page asks something else: the others end, and are kept.
 */
export function useAnswer<T>(
  chart: string,
  words: unknown[],
  ask: (asked: Asked, query: { signal: AbortSignal }) => Promise<T>,
  asked?: Asked | null,
  /** Or it waits for something else, unless the answer is known. */
  isReady = true
) {
  const scope = useScope()
  const { track } = useAnalytics()
  const isItsTurn = useContext(ItsTurn)
  const about = asked === undefined ? scope.asked : asked
  return useQuery({
    queryKey: [chart, ...words, about],
    queryFn: async (query) => {
      const start = Date.now()
      const answer = await ask(about!, query)
      track('query_executed', { chart_type: chart, duration_ms: Date.now() - start })
      return answer
    },
    enabled: isReady && isItsTurn && Boolean(about?.connection_id),
    placeholderData: keepPreviousData,
  })
}

/**
 * The same, about this period and the one before. `before` is null when there is nothing to
 * compare with, and undefined until we know.
 */
export function useCompared<Now, Before>(
  chart: string,
  words: unknown[],
  ask: (asked: Asked) => Promise<Now>,
  askBefore: (asked: Asked) => Promise<Before>
) {
  const { isLoading, asked } = useEarlier()
  const now = useAnswer(chart, words, ask)
  const old = useAnswer(chart, ['before', ...words], askBefore, asked)
  // Two answers can only be compared when they are both about the same question.
  const isPair = old.data !== undefined && old.isPlaceholderData === now.isPlaceholderData
  const before = isPair ? old.data : undefined
  return { now, before: asked || isLoading ? before : null }
}
