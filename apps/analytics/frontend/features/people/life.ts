import { saidDay, saidTime, timeOf } from '@/lib/moments'
import { counted, duration } from '@/lib/words'
import type { Event } from '@/types'

/** Something they did. */
export interface Moment {
  at: number
  name: string
  properties: Record<string, unknown>
  /** The first time they did a step that counts. */
  isFirst: boolean
}

/** From an event to the next one, without a long pause. It starts with its first moment. */
export type Visit = Moment[]

const SECOND = 1000
const MINUTE = 60 * SECOND

/** Their events from the first to the last. The server starts with the last. */
export function momentsOf(events: Event[], steps: string[]): Moment[] {
  const left = new Set(steps)
  return [...events].reverse().map(({ event_name: name, timestamp, properties }) => ({
    at: timeOf(timestamp),
    name,
    properties,
    isFirst: left.delete(name),
  }))
}

/** The last visit first. */
export function visitsOf(moments: Moment[], minutes: number): Visit[] {
  const visits: Visit[] = []
  let before = -Infinity
  for (const moment of moments) {
    if (moment.at - before > minutes * MINUTE) visits.unshift([])
    visits[0].push(moment)
    before = moment.at
  }
  return visits
}

/** Visits that show without scrolling. */
export const NEAR = 8

/** The visit to look at first: the last one where something counts, or simply the last one. */
export const placeOfVisit = (visits: Visit[]) =>
  Math.max(
    0,
    visits.slice(0, NEAR).findIndex((visit) => visit.some(({ isFirst }) => isFirst))
  )

/** "21:14, 10m 39s". */
export function saidVisit(visit: Visit): string {
  const [start, end] = [visit[0].at, visit[visit.length - 1].at]
  return end > start ? `${saidTime(start)}, ${duration((end - start) / SECOND)}` : saidTime(start)
}

/** "53 events in 9 visits, from Nov 26 to Dec 13." */
export function saidLife(visits: Visit[], isAll: boolean, now: Date): string {
  const moments = visits.flat()
  const days = moments.map(({ at }) => at)
  const [first, last] = [Math.min(...days), Math.max(...days)].map((at) => saidDay(at, now))
  const when = first === last ? `on ${last}` : `from ${first} to ${last}`
  const events = counted(moments.length, 'event')
  const inVisits = `in ${counted(visits.length, 'visit')}, ${when}.`
  return isAll ? `${events} ${inVisits}` : `The last ${events}, ${inVisits}`
}
