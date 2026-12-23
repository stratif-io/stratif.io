import { useTimeLimit } from '@/features/connections/hooks/useConnectionsData'
import { useScope } from '@/features/question/hooks/useScope'
import type { Measure } from '../measures'

/** What the requests about a measure have in common: they go together, and not for too long. */
export function useRequest({ key, name }: Measure) {
  const { connection } = useScope()
  const limit = useTimeLimit(connection ?? '')
  return async (querySnippet: string) => ({
    groupKey: key,
    timeoutMs: await limit(),
    meta: { cardName: name, querySnippet },
  })
}
