import { parseISO } from 'date-fns'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import type { Break, BrokenStep, Days } from '@/types'
import { proofOf, wayTo } from '../breaks'

const rangeOf = ({ from, to }: Days) => ({ from: parseISO(from), to: parseISO(to) })

/** From what goes wrong to the page that shows more of it. */
export function useWayTo() {
  const { sewWhere } = useFollow()
  const { filters: known } = useScope()
  const ask = useAsk()
  return {
    /** The thread of its people. */
    people: (one: Break) => {
      const { days, filters, thread } = wayTo(one)
      sewWhere(rangeOf(days), filters, ...thread)
    },
    /** The funnel where they stop, and the others go on. */
    funnel: (one: BrokenStep) => {
      const { days, filters, words } = proofOf(one)
      ask({
        path: '/funnel',
        words,
        range: rangeOf(days),
        filters: { ...known, ...filters },
      })
    },
  }
}
