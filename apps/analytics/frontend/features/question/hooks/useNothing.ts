import { format, subDays } from 'date-fns'
import { MOST_DAYS } from '@/lib/history'
import { dates } from '@/lib/period'
import { useAsk } from './useAsk'
import { useScope } from './useScope'
import { daysAgo, useDays } from './useWarehouse'

const MONTH = 30

/** What to say, and where to go, when no event matches the question. */
export function useNothing() {
  const { period, filters, people } = useScope()
  const { data: days } = useDays()
  const ask = useAsk()

  const { start_date = '', end_date = '9999' } = dates(period)
  const all = [...(days?.keys() ?? [])].sort()
  const last = all[all.length - 1]
  const title = 'Nothing happened here'
  const noEvent = 'Your warehouse has no event at all on these days.'

  if (last && !all.some((day) => start_date.slice(0, 10) <= day && day <= end_date.slice(0, 10))) {
    const to = new Date(`${last}T00:00`)
    return {
      title,
      detail: noEvent,
      next: {
        label: `See the ${MONTH} days up to ${format(to, 'MMM d')}`,
        onSelect: () => ask({ range: { from: subDays(to, MONTH - 1), to } }),
      },
    }
  }
  // An old export, or a sample: nothing happened on any of the days that we asked about.
  if (days && !last && start_date.slice(0, 10) >= daysAgo(MOST_DAYS - 1)) {
    const next = {
      label: 'See everything since the first event',
      onSelect: () => ask({ range: { from: null, to: null } }),
    }
    return { title, detail: noEvent, next }
  }
  const detail = 'No event matches these words. Take a longer period, or fewer conditions.'
  if (Object.values(filters).some(Boolean)) {
    const next = { label: 'Take the conditions away', onSelect: () => ask({ filters: {} }) }
    return { title, detail, next }
  }
  const next = { label: 'See everybody again', onSelect: () => ask({ people: null }) }
  return { title, detail, next: people ? next : undefined }
}
