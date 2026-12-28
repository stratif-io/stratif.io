import { count, percent } from '@stratif-io/design-system'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { wordsOf } from '@/features/analytics/funnel/steps'
import { labelled, propertyNamed, saidValues } from '@/lib/conditions'
import { daysOf, type About } from '@/lib/thread'
import { capital, counted, didEvent, eventName, listed, people } from '@/lib/words'
import type { Break, BrokenStep, Days, Stitch } from '@/types'

/** The words of what goes wrong: for whom, how much, and against what. */

/** "on Android with app version 5.2 and plan Team": where people are, then what they have. */
function placeOf(group: Break['group'], { properties }: About): string {
  const said = Object.entries(group).map(([name, value]) => {
    const property = propertyNamed(name, properties)
    return { ...saidValues(property, [value]), had: labelled(property, value) }
  })
  const isHad = ({ before }: { before: string }) => before.startsWith('with ')
  const places = said.filter((one) => !isHad(one)).map(({ before, words }) => `${before} ${words}`)
  const had = listed(said.filter(isHad).map(({ had }) => had))
  return [...places, had && `with ${had}`].filter(Boolean).join(' ')
}

const WEEK = 7 // days
/** The page ends before today, or the warehouse did: nobody knows what happens now. */
export const isOver = ({ to }: Days, { now, until }: About) =>
  Boolean(until) || differenceInCalendarDays(now, parseISO(to)) > WEEK

/** "between Nov 16 and Dec 12". */
function inDays(days: Days, { now }: About): string {
  const { before, words } = daysOf(days, now)
  return `${before} ${words}`.trim()
}

/** "since Nov 16", when it is until yesterday: the last days can be missing. */
const lately = (days: Days, about: About): string =>
  about.until || differenceInCalendarDays(about.now, parseISO(days.to)) > 1
    ? inDays(days, about)
    : `since ${daysOf({ from: days.from, to: days.from }, about.now).words}`

/** "On Android, “Opened checkout” leads to “Paid” 42% of the time, against 90% elsewhere". */
function brokenStep(one: BrokenStep, about: About): string {
  const { start, end, share, elsewhere, before } = one
  const place = placeOf(one.group, about)
  const leads = isOver(one, about) ? 'led' : 'leads'
  const [usual, where] = elsewhere === null ? [before, 'before'] : [elsewhere, 'elsewhere']
  const against = `against ${percent(usual ?? 0)}`
  const says = share
    ? `${leads} to ${eventName(end)} ${percent(share)} of the time, ${against} ${where}`
    : `never ${leads} to ${eventName(end)}, ${against} of the time ${where}`
  return `${place && `${capital(place)}, `}${eventName(start)} ${says}`
}

/** The people of a break, then what is said of them. The title leaves out when they came. */
function whoLeft(one: Extract<Break, { kind: 'people' }>, about: About, came = '') {
  const stopped = `stopped coming, against ${percent(one.elsewhere)} of the others`
  return [
    `${count(one.gone)} of the ${people(one.people)}`,
    ` ${placeOf(one.group, about)}${came && ` who came ${came}`} ${stopped}`,
  ]
}

export const titleOf = (one: Break, about: About): string =>
  one.kind === 'step' ? brokenStep(one, about) : whoLeft(one, about).join('')

/** Since when, and for how many people. */
export function detailOf(one: Break, about: About): string {
  if (one.kind === 'people')
    return `They came ${inDays(one.came, about)}, and not once ${lately(one.away, about)}.`
  const often = one.times > one.people ? ` ${counted(one.times, 'time')}` : ''
  const did = `${people(one.people)} ${didEvent(one.start)}${often}`
  const says = `${capital(lately(one, about))}, ${did}.`
  // The title says it already when there is nobody else.
  if (one.before === null || one.elsewhere === null) return says
  const usual = `${eventName(one.end)} within a day ${percent(one.before)} of the time`
  return `${says} Before, it led to ${usual}.`
}

/** The title and its detail in one sentence, where the number of its people goes to them. */
export function saysOf(one: Break, about: About): (string | { text: string })[] {
  if (one.kind === 'step') {
    const when = capital(lately(one, about))
    return [
      `${brokenStep(one, about)}. ${when}, `,
      { text: people(one.people) },
      ` ${didEvent(one.start)}.`,
    ]
  }
  const [who, says] = whoLeft(one, about, inDays(one.came, about))
  return [{ text: who }, `${says}.`]
}

/** Another page about a break: its days, and its conditions with those of the page. */
interface Way {
  days: Days
  filters: Record<string, string>
}

/** For a condition, "a|b" is one of two values. */
const isCut = ([, value]: [string, string]) => value.includes('|')
const conditions = (has: [string, string][]) => Object.fromEntries(has.filter((one) => !isCut(one)))

/** The thread of these people, and its stitches. */
export function wayTo(one: Break): Way & { thread: Stitch[] } {
  const has = Object.entries(one.group)
  if (one.kind === 'step') {
    const whole = has.filter(isCut).map(([is, value]) => ({ is, value, event: one.start }))
    return {
      days: { from: one.from, to: one.to },
      filters: conditions(has),
      thread: [{ did: one.start }, ...whole],
    }
  }
  const { came, away } = one
  const are = has.map(([is, value]): Stitch => ({ is, value }))
  const days = { from: came.from, to: away.to }
  return { days, filters: {}, thread: [came, ...are, { ...away, not: true }] }
}

/**
 * The funnel where this step is, with those who stop there next to the others. The last property
 * tells them apart, and the others have the first ones too: people with other versions, on Android.
 */
export function proofOf({ group, start, end, from, to }: BrokenStep): Way & {
  words: Record<string, string | null>
} {
  const has = Object.entries(group)
  const split = has.find(isCut) ?? has[has.length - 1]
  return {
    days: { from, to },
    filters: conditions(has.filter((one) => one !== split)),
    words: {
      ...wordsOf([{ name: start }, { name: end }]),
      ...(split && { by: split[0], group: split[1] }),
    },
  }
}
