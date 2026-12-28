import { average } from '@stratif-io/design-system'
import { span } from './period'

/** The words of a change, and of a time. */

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "1 event", "2,521 events". */
export const counted = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`

/** "1 person", "2,521 people". */
export const people = (count: number) => counted(count, 'person', 'people')

/** What a list leaves out, if anything. */
export const onlyTop = (here: number, all: number) =>
  here < all &&
  `Only the top ${here.toLocaleString('en-US')} are here, out of ${all.toLocaleString('en-US')}.`

/** How many come on average: "41 people a day", "1 person every 4 Mondays". */
export function often(number: number, day = 'day'): string {
  if (number === 0) return 'nobody'
  const days = Math.round(1 / number)
  if (days > 1) return `1 person every ${days.toLocaleString('en-US')} ${day}s`
  const text = average(number)
  const who = `${text} ${text === '1' ? 'person' : 'people'}`
  return day === 'day' ? `${who} a day` : `${who} on a ${day}`
}

const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/ // in Hebrew, or in Arabic
/** A name between two marks that nobody sees: it does not move the numbers next to it. */
export const inPlace = (name: string) => (RIGHT_TO_LEFT.test(name) ? `\u2068${name}\u2069` : name)

const LONGEST = 80 // characters of an address in a sentence
/** Many tools name the event of a page by its address. */
const isPage = (event: string) => /^\S*\/\S*$/.test(event)

/** An event in a sentence: "/demo", "“signup”". */
export function eventName(event: string): string {
  const short = inPlace(event.length > LONGEST ? `${event.slice(0, LONGEST)}…` : event)
  return isPage(event) ? short : `“${short}”`
}

const SEEN = { did: 'saw', do: 'see', done: 'seen' }

/** People see a page, and do anything else. */
export const verbOf = (event: string | undefined, said: keyof typeof SEEN) =>
  event && isPage(event) ? SEEN[said] : said

/** What people did, and what they did not: "saw /demo", "do “signup”". */
export const didEvent = (event: string) => `${verbOf(event, 'did')} ${eventName(event)}`
export const doEvent = (event: string) => `${verbOf(event, 'do')} ${eventName(event)}`

/** What it is to come back, on a page that only counts some events: "signup", "a|b". */
export function comingBack(events?: string | null): string {
  if (!events) return ''
  const names = events.split('|')
  const what =
    names.length > 2 ? `do one of these ${names.length} events` : names.map(doEvent).join(' or ')
  return `Here, to come back is to ${what} again.`
}

/** "events", "events and people", "events, people and visits". */
export const listed = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join()

const SAME = 0.005 // half a percent: nobody would see it

/** "49%". A fall of 100% leaves nothing. */
export function size(change: number) {
  const percents = Math.round(100 * Math.abs(change))
  return `${(change > -1 && change < 0 ? Math.min(99, percents) : percents).toLocaleString('en-US')}%`
}

/** By how much a number has changed. Nothing if it was zero, or under: that has no percentage. */
export function changeOf(now: number, before: number | null | undefined): number | null {
  return before && before > 0 ? now / before - 1 : null
}

/** "+49%", "−3%", "no change". */
export function signed(change: number | null): string {
  if (change === null) return ''
  if (Math.abs(change) < SAME) return 'no change'
  return `${change > 0 ? '+' : '−'}${size(change)}`
}

const THINGS = { up: 'more', down: 'fewer', same: 'as many' }

/** The end of a sentence: ", 49% more than in the 13 weeks before". */
export function versus(change: number | null, days: number, words = THINGS): string {
  if (change === null) return ''
  const before = days === 1 ? 'the day before' : `in the ${span(days)} before`
  if (Math.abs(change) < SAME) return `, ${words.same} as ${before}`
  return `, ${size(change)} ${change > 0 ? words.up : words.down} than ${before}`
}

/** The time of a query, in milliseconds: "412 ms", "1.4 s". */
export const brief = (ms: number) =>
  Math.round(ms) < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`

/** A time in seconds: "45s", "3m 05s", "2h 05m", "2.3 days". */
export function duration(seconds: number): string {
  const all = Math.round(seconds)
  const two = (value: number) => String(value).padStart(2, '0')
  if (all < 60) return `${all}s`
  if (all < 3600) return `${Math.floor(all / 60)}m ${two(all % 60)}s`
  if (all < 86_400) return `${Math.floor(all / 3600)}h ${two(Math.floor((all % 3600) / 60))}m`
  return `${(all / 86_400).toFixed(1)} days`
}
