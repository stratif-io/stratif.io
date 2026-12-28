import { parseISO } from 'date-fns'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import type { Way } from '../ways'

/** Goes from what changed to the page, or to the thread, that shows more of it. */
export function useWay() {
  const { sewWhere } = useFollow()
  const { filters: known } = useScope()
  const ask = useAsk()
  return ({ days, filters, ...way }: Way) => {
    const range = { from: parseISO(days.from), to: parseISO(days.to) }
    if ('thread' in way) sewWhere(range, filters, ...way.thread)
    else ask({ ...way, range, filters: { ...known, ...filters } })
  }
}
