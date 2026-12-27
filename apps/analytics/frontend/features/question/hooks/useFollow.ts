import { useMemo } from 'react'
import { withCondition, type Filters } from '@/lib/conditions'
import { openThread, peopleOf, sewOn, writePeople } from '@/lib/people'
import { writeThread } from '@/lib/thread'
import type { DateRange, Stitch } from '@/types'
import { useAsk } from './useAsk'
import { useScope } from './useScope'
import { EVENT } from './useWarehouse'

/**
 * From a page to the people behind it, on the page of their thread. Some pages count `every` event,
 * and say nothing of a condition that would keep only one.
 */
export function useFollow({ every = false } = {}) {
  const ask = useAsk()
  const { range, filters, people } = useScope()
  return useMemo(() => {
    const page = { range, filters: every ? withCondition(filters, EVENT, []) : filters, people }
    const go = ({ thread, ...scope }: ReturnType<typeof sewOn>) =>
      ask({ path: '/thread', words: { thread: writeThread(thread) }, ...scope })
    const sewWhere = (range: DateRange, more: Filters, ...stitches: Stitch[]) =>
      go(sewOn({ ...page, range, filters: { ...page.filters, ...more } }, stitches))
    return {
      /** Where the people of this page come from. */
      open: () => go(openThread(page) ?? sewOn(page, [])),
      /** The people of this page who did, were or had this too. */
      sew: (...stitches: Stitch[]) => go(sewOn(page, stitches)),
      /** The same, in some of the days of this page. */
      sewIn: (range: DateRange, ...stitches: Stitch[]) => sewWhere(range, {}, ...stitches),
      /** The same, where more conditions are true. */
      sewWhere,
      /** The same people, for the address of another page. */
      peopleWho: (...stitches: Stitch[]) => writePeople(peopleOf(page, stitches)),
    }
  }, [ask, every, range, filters, people])
}
