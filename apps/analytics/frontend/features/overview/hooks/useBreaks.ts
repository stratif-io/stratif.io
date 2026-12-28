import { useEffect, useState } from 'react'
import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { usePivotOptions } from '@/features/question/hooks/useWarehouse'
import { useAbout } from '@/features/thread/hooks/useThread'
import { fetchBreaks } from '@/lib/api'
import type { Found } from '@/types'

const LONG = 5000 // ms: the title of the page does not wait for more
/** The same one each time: the page does not draw it again. */
export const NOTHING: Found = { breaks: [], better: null }
const WHAT = { cardName: 'What goes wrong', querySnippet: 'the last weeks' }

/**
 * What goes wrong at the end of the period, and what goes better. It is asked once the page has
 * its first number: a warehouse can have a single question at a time.
 */
export function useBreaks(isReady: boolean) {
  const { asked, filters, people } = useScope()
  const about = useAbout()
  const names = usePivotOptions()
  const { until } = about
  // An event alone has no step to end, and people are picked for what they no longer do.
  const isAsked = !filters.event_name && !people
  const { connection_id, end_date } = asked
  const { data, isPlaceholderData, error, refetch } = useAnswer(
    'breaks',
    [],
    async (asked, { signal }) => ({
      found: await fetchBreaks(asked, { signal, meta: WHAT }),
      until,
    }),
    // Every period that ends on the same day has the same answer.
    isAsked ? { connection_id, end_date: end_date?.slice(0, 10), filters } : null,
    isReady
  )
  const before = isPlaceholderData ? data : undefined
  const isKnown = isAsked && data !== undefined && !before && !names.isPending

  // Once the page has its usual title, only an answer takes it away.
  const [isLate, setLate] = useState(false)
  const goesOn = !isKnown && (isLate || !isAsked || Boolean(error))
  if (goesOn !== isLate) setLate(goesOn)
  const isWaiting = !isKnown && !goesOn
  useEffect(() => {
    if (!isWaiting) return
    const timer = setTimeout(() => setLate(true), LONG)
    return () => clearTimeout(timer)
  }, [isWaiting])

  const shown = isKnown ? data : isWaiting ? before : undefined
  return {
    found: shown?.found ?? NOTHING,
    /** What their words are about: their own page. */
    about: { ...about, until: shown?.until },
    /** They answer the question before. */
    old: isWaiting && shown !== undefined,
    /** The first one can still be the title. */
    isExpected: isWaiting && !before,
    error: isKnown ? null : error,
    refetch,
  }
}
