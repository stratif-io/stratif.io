import { parseISO } from 'date-fns'
import { useFollow } from '@/features/question/hooks/useFollow'
import type { Break } from '@/types'
import { wayTo } from '../breaks'

/** Opens the thread of the people of a break. */
export function useWayTo() {
  const { sewWhere } = useFollow()
  return (one: Break) => {
    const { days, filters, thread } = wayTo(one)
    sewWhere({ from: parseISO(days.from), to: parseISO(days.to) }, filters, ...thread)
  }
}
