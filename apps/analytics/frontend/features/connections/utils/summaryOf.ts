import { startOfDay } from 'date-fns'
import { said } from '@/lib/period'
import { counted, people } from '@/lib/words'
import type { Discovery } from '@/types'

/** "6,724 events by 923 people, between Apr 10 and Dec 25." */
export function summaryOf({ preview: { events, people: count, first, last } }: Discovery) {
  const day = (moment: string) => startOfDay(new Date(moment))
  const when = first && last ? said({ from: day(first), to: day(last) }, new Date()) : null
  const words = when && [when.before, when.words].filter(Boolean).join(' ')
  return `${counted(events, 'event')} by ${people(count)}${words ? `, ${words}` : ''}.`
}
