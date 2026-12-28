import { useMemo } from 'react'
import { useAnswer } from '@/features/question/hooks/useAnswer'
import { fetchLoyalty } from '@/lib/api'
import { loyaltyOf } from '../answer'

/** On how many days people came, and since when they are away. */
export function useLoyalty() {
  const query = useAnswer('loyalty', [], (asked) =>
    fetchLoyalty(asked, { meta: { cardName: 'Loyalty', querySnippet: 'who kept coming back' } })
  )
  const shown = query.data
  const loyalty = useMemo(() => shown && loyaltyOf(shown), [shown])
  return { query, shown, loyalty }
}
