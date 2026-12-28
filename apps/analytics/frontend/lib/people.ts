import { isEqual, max, min, parseISO, startOfDay } from 'date-fns'
import type { DateRange, Granularity, Stitch } from '@/types'
import { bucketAfter, bucketsBetween } from './buckets'
import { dates, earlier, parsePeriod, periodOf, writePeriod, type Period } from './period'
import type { Scope } from './scope'
import { daysOf, idOf, isLater, isPeriod, readList, saidWho, type About } from './thread'

/**
 * The people of a page. They are at the end of a thread, or of several: each one has the days and
 * the conditions that it was followed with, which are not always those of the page.
 */
export interface Followed {
  from?: string
  to?: string
  filters?: Record<string, string>
  thread?: Stitch[]
}

type Page = Pick<Scope, 'range' | 'filters' | 'people'>

export const readPeople = (text: string | null) => readList<Followed>(text)
export const writePeople = (people: Followed[]) => (people.length ? JSON.stringify(people) : null)

/** The days and the conditions of a page, the way a thread keeps them. */
function placeOf({ range, filters }: Omit<Page, 'people'>): Followed {
  const { from, to } = writePeriod(range)
  const said = Object.entries(filters).filter((one): one is [string, string] => Boolean(one[1]))
  return { ...(from && { from, to }), ...(said.length && { filters: Object.fromEntries(said) }) }
}

/** The people at the end of a thread, for another page. No thread, no choice: it is everybody. */
export const peopleOf = (page: Page, thread: Stitch[]): Followed[] => [
  ...readPeople(page.people),
  ...(thread.length ? [{ ...placeOf(page), thread }] : []),
]

const rangeOf = ({ from = '', to = '' }: Followed): DateRange =>
  parsePeriod(new URLSearchParams({ from, to })) ?? { from: null, to: null }

/** Some days are in this stitch, and it says nothing of the others. */
const isDated = (stitch: Stitch) =>
  'from' in stitch || ('analysis' in stitch && /^\d{4}-\d\d/.test(stitch.row ?? ''))

/**
 * The people to compare those of a page with, one period earlier. Those who were followed for what
 * they did in the days of the page had not done it yet: the others are those who did it then. No
 * comparison is fair when the days that chose them are in one of the two periods only.
 */
export function peopleBefore(people: Followed[], period: Period, now: Date): Followed[] | null {
  const before = earlier(period)
  const { start_date: from, end_date: to } = dates(before)
  const all = people.map((one) => {
    const chosen = periodOf(rangeOf(one), now)
    if (!chosen || chosen.to < before.from || chosen.from > period.to) return one
    if (chosen.from <= before.from && chosen.to >= period.to) return one
    const isSame = isEqual(chosen.from, period.from) && isEqual(chosen.to, period.to)
    return isSame && !one.thread?.some(isDated) ? { ...one, from, to } : null
  })
  return all.every((one) => one !== null) ? all : null
}

/** The last thread that gave the people of a page. Nothing when it is about everybody. */
export function openThread({ people }: Page) {
  const all = readPeople(people)
  const last = all.at(-1)
  if (!last) return null
  return {
    range: rangeOf(last),
    filters: last.filters ?? {},
    people: writePeople(all.slice(0, -1)),
    thread: last.thread ?? [],
  }
}

/** A figure about a single event counts the values and the days of this event, and no other. */
function only(event: string, stitch: Stitch): Stitch {
  if (isPeriod(stitch)) return stitch
  if ('analysis' in stitch) return { ...stitch, filters: { event_name: event } }
  if ('returned' in stitch) return { days: 2, event, ...(stitch.not && { not: true }) }
  return 'is' in stitch || 'days' in stitch || 'from' in stitch ? { ...stitch, event } : stitch
}

/**
 * The thread that goes on from a figure of a page, with as many people as the figure says. Those of
 * the page have a thread: the new stitches go at its end, unless the page has other days or other
 * conditions, or unless they would count less there. Then a new thread starts, among these people.
 */
export function sewOn(page: Page, stitches: Stitch[]): Page & { thread: Stitch[] } {
  const { range, filters, people } = page
  const { event_name: did, ...others } = filters
  // A page about a single event is about those who did it: in a thread, it is one more stitch.
  if (did && !did.includes('|')) {
    const at = stitches.map(isPeriod).lastIndexOf(true) + 1
    const said = stitches.map((stitch) => only(did, stitch))
    const had = said.slice(at).filter((stitch) => idOf(stitch) !== idOf({ did }))
    // An analysis has its own conditions: it says the event already.
    const first = 'analysis' in (had[0] ?? {}) ? [] : [{ did }]
    return sewOn({ ...page, filters: others }, [...said.slice(0, at), ...first, ...had])
  }
  const last = openThread(page)
  const isSame = last && JSON.stringify(placeOf(last)) === JSON.stringify(placeOf(page))
  return isSame && !isLater(last.thread, stitches)
    ? { range, filters, people: last.people, thread: [...last.thread, ...stitches] }
    : { range, filters, people, thread: stitches }
}

/** The days of a page that are in the week, the month… that starts on `first`. */
export function daysIn(first: string, unit: Granularity, range: DateRange | null) {
  const last = bucketsBetween(first, bucketAfter(first, unit), 'day').at(-2)!
  const { from = first, to = last } = range ? writePeriod(range) : {}
  const day = (moment: string) => moment.slice(0, 10)
  return { from: from > first ? day(from) : first, to: to < last ? day(to) : last }
}

/** The days of a page, and all those that a thread needs, as a week that its period cuts. */
export function daysWith({ from, to }: DateRange, first: string, last: string, now: Date) {
  if (!from || !to) return { from, to }
  return {
    from: min([from, parseISO(first)]),
    to: max([to, min([parseISO(last), startOfDay(now)])]),
  }
}

/** "saw /demo and were in Iceland in May", after "those who". */
export function saidPeople(people: Followed[], range: DateRange, about: About): string {
  const { from: first, to: last } = writePeriod(range)
  return people
    .map(({ from, to, thread = [] }) => {
      const did = saidWho(thread, about) || 'came'
      if (from === first && to === last) return did
      if (!from || !to) return `${did} at any time`
      const { before, words } = daysOf({ from, to }, about.now)
      return `${did} ${before} ${words}`.replace('  ', ' ')
    })
    .join(', and who ')
}
