import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAnalyses } from '@/features/analyses/hooks/useAnalyses'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useScope } from '@/features/question/hooks/useScope'
import { useProperties } from '@/features/question/hooks/useWarehouse'
import { clock } from '@/lib/period'
import { readThread, writeThread, type About } from '@/lib/thread'
import type { Stitch } from '@/types'

/** The thread is in the address, with the look that is open on its last line. */
export function useThread() {
  const [address] = useSearchParams()
  const ask = useAsk()
  const written = address.get('thread')
  const thread = useMemo(() => readThread(written), [written])
  const follow = useCallback(
    (thread: Stitch[], look: string | null = null) =>
      ask({ words: { thread: writeThread(thread), look } }),
    [ask]
  )
  const open = useCallback((look: string) => ask({ words: { look }, replace: true }), [ask])
  return { thread, look: address.get('look'), follow, open }
}

/** What the words of a thread are about. */
export function useAbout(): About {
  const { period } = useScope()
  return {
    properties: useProperties(),
    analyses: useAnalyses().data ?? [],
    now: clock(),
    until: period && !period.open ? period.to : undefined,
  }
}
