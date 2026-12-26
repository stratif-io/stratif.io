import { useMemo } from 'react'
import { openThread, sewOn } from '@/lib/people'
import { writeThread } from '@/lib/thread'
import type { Stitch } from '@/types'
import { useAsk } from './useAsk'
import { useScope } from './useScope'

/** From a page to the people behind it, on the page of their thread. */
export function useFollow() {
  const ask = useAsk()
  const { range, filters, people } = useScope()
  return useMemo(() => {
    const page = { range, filters, people }
    const go = ({ thread, ...scope }: ReturnType<typeof sewOn>) =>
      ask({ path: '/thread', words: { thread: writeThread(thread) }, ...scope })
    return {
      /** Where the people of this page come from. */
      open: () => go(openThread(page) ?? sewOn(page, [])),
      /** The people of this page who did, were or had this too. */
      sew: (...stitches: Stitch[]) => go(sewOn(page, stitches)),
    }
  }, [ask, range, filters, people])
}
