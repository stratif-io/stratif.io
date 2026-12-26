import { format, isSameYear, startOfDay } from 'date-fns'
import { clock, dates } from '@/lib/period'
import { useAsk } from './useAsk'
import { useScope } from './useScope'
import { useDays } from './useWarehouse'

/** Where to go when a period has too little to say: as far back as the events go. */
export function useLonger() {
  const { period } = useScope()
  const { data: days } = useDays()
  const ask = useAsk()

  const [first] = [...(days?.keys() ?? [])].sort()
  const { start_date } = dates(period)
  if (!first || !start_date || start_date.slice(0, 10) <= first) return undefined
  const from = new Date(`${first}T00:00`)
  const to = startOfDay(clock())
  return {
    label: `See everything since ${format(from, isSameYear(from, to) ? 'MMM d' : 'MMM d, yyyy')}`,
    onSelect: () => ask({ range: { from, to } }),
  }
}
