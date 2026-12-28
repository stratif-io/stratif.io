import { saidDay, saidMoment, saidSecond, timeOf } from '@/lib/moments'
import { counted, didEvent } from '@/lib/words'
import type { RawEventsResponse } from '@/types'

/** "Dec 13, 23:55:51", with the year when it is not this one. */
export function momentOf(timestamp: string, now: Date): string {
  const at = timeOf(timestamp)
  return Number.isNaN(at) ? timestamp : `${saidDay(at, now)}, ${saidSecond(at)}`
}

/** How many events there are, and which one came last. */
export function answerOf(
  { total, data: [last] }: Pick<RawEventsResponse, 'total' | 'data'>,
  now: Date
): { title: string; detail?: string } {
  const which = total === 1 ? 'The only one' : 'The last one'
  return {
    title: counted(total, 'event'),
    detail:
      last &&
      `${which}: ${last.user_id ?? 'somebody'} ${didEvent(last.event_name)} ` +
        `on ${saidMoment(last.timestamp, now)}.`,
  }
}
