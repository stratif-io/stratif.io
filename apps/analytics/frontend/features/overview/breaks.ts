import { count, percent } from '@stratif-io/design-system'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { labelled, propertyNamed, saidValues } from '@/lib/conditions'
import { daysOf, having, type About } from '@/lib/thread'
import { capital, didEvent, eventName, listed, people, verbOf } from '@/lib/words'
import type {
  Because,
  Break,
  ChangedReturn,
  ChangedStep,
  Days,
  PeopleLeaving,
  SourceStopped,
} from '@/types'

/** The words of what changed: for whom, how much, and against what. */

/** Some words, or a number that goes to its people. */
type Piece = string | { text: string }

/** The words of each property: where people are first, then what they have. */
function saidOf(group: Break['group'], { properties }: Pick<About, 'properties'>) {
  const said = Object.entries(group).map(([name, value]) => {
    const property = propertyNamed(name, properties)
    return { ...saidValues(property, [value]), named: labelled(property, value) }
  })
  const isHad = ({ before }: { before: string }) => before.startsWith('with ')
  return { places: said.filter((one) => !isHad(one)), had: said.filter(isHad) }
}

/** "on Android with app version 5.2 and plan Team". */
export function placeOf(group: Break['group'], about: Pick<About, 'properties'>): string {
  const { places, had } = saidOf(group, about)
  const theirs = listed(had.map(({ named }) => named))
  return [...places.map(({ before, words }) => `${before} ${words}`), theirs && `with ${theirs}`]
    .filter(Boolean)
    .join(' ')
}

const LONGEST = 22 // letters: a figure has little room at the end of a line
const short = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST).trim()}…` : name)

/** "from Ads", "with plan Free". */
export const shortPlaceOf = (group: Break['group'], about: Pick<About, 'properties'>) =>
  short(placeOf(group, about))

/** "Ads", "plan Free", "Android 5.2". */
export function nameOf(group: Break['group'], about: Pick<About, 'properties'>): string {
  const { places, had } = saidOf(group, about)
  const words = [...places, ...had].map(({ words }) => words)
  if (words.length > 1) return short(words.join(' '))
  return short(placeOf(group, about).replace(/^(in|on|from|with) /, ''))
}

const WEEK = 7 // days
/** For how many days nothing is known. New people have a week to come back. */
const missing = ({ kind, to }: Break, { now }: About) =>
  differenceInCalendarDays(now, parseISO(to)) - (kind === 'return' ? WEEK : 0)

/** The page ends before today, or the warehouse did: nobody knows what happens now. */
export const isOver = (one: Break, about: About) =>
  Boolean(about.until) || missing(one, about) > WEEK

/** It goes on until yesterday: the last days can be missing. */
const goesOn = (one: Break, about: About) => !about.until && missing(one, about) <= 1

/** "between Nov 16 and Dec 12". */
function inDays(days: Days, { now }: About): string {
  const { before, words } = daysOf(days, now)
  return `${before} ${words}`.trim()
}

/** "since Nov 16", or its days when it is not known until yesterday. */
const lately = (one: Break, about: About): string =>
  goesOn(one, about)
    ? `since ${daysOf({ from: one.from, to: one.from }, about.now).words}`
    : inDays(one, about)

/** "42%" and "90%". Two shares that would look the same have one more figure: "3.8%" and "4.3%". */
function apart(one: number, other: number): [string, string] {
  const decimals = percent(one) === percent(other) ? 1 : 0
  return [percent(one, decimals), percent(other, decimals)]
}

/** "42%", then "against 90% elsewhere", or "up from 18%". */
function compared(one: ChangedStep | ChangedReturn, isBetter: boolean, unit = '') {
  const isAlone = isBetter || one.elsewhere === null
  const [share, usual] = apart(one.share, (isAlone ? one.before : one.elsewhere) ?? 0)
  if (isBetter) return { share, usual: `up from ${usual}` }
  return { share, usual: `against ${usual}${unit} ${isAlone ? 'before' : 'elsewhere'}` }
}

/** "On Android, “Opened checkout” leads to “Paid” 42% of the time, against 90% elsewhere". */
function saidStep(one: ChangedStep, about: About, isBetter: boolean): string {
  const place = placeOf(one.group, about)
  const [start, end] = [eventName(one.start), eventName(one.end)]
  const leads = isOver(one, about) ? 'led' : 'leads'
  const { share, usual } = compared(one, isBetter, one.share ? '' : ' of the time')
  const says = one.share
    ? `${leads} to ${end} ${share} of the time, ${usual}`
    : `never ${leads} to ${end}, ${usual}`
  return `${place && `${capital(place)}, `}${start} ${says}`
}

/** "On Android, 12% of new people come back within a week, against 40% elsewhere". */
function saidReturn(one: ChangedReturn, about: About, isBetter: boolean): string {
  const place = placeOf(one.group, about)
  const [come, comes] = isOver(one, about) ? ['came', 'came'] : ['come', 'comes']
  const { share, usual } = compared(one, isBetter)
  const who = one.share ? `${share} of new people ${come}` : `no new person ${comes}`
  const says = `${place && `${place}, `}${who} back within a week`
  return `${capital(says)}, ${usual}`
}

/** "20 people a week come from Ads, against 250 before". */
function saidSource(one: SourceStopped, about: About): string {
  const [come, comes] = isOver(one, about) ? ['came', 'came'] : ['come', 'comes']
  const place = placeOf(one.group, about)
  const some = Math.round(one.people)
  if (!some) {
    const nobody = one.people ? 'Almost nobody' : 'Nobody'
    return `${nobody} ${comes} ${place} any more, against ${people(one.before)} a week before`
  }
  return `${people(some)} a week ${some === 1 ? comes : come} ${place}, against ${count(one.before)} before`
}

/** The people of a break, then what is said of them. The title leaves out when they came. */
function whoLeft(one: PeopleLeaving, about: About, came = '') {
  const stopped = `stopped coming, against ${percent(one.elsewhere)} of the others`
  return [
    `${count(one.gone)} of the ${people(one.people)}`,
    ` ${placeOf(one.group, about)}${came && ` who came ${came}`} ${stopped}`,
  ]
}

const ALIKE = 0.1 // of what it was: nobody would call it a change

/** What is said of those who are more than before, in full or next to its figure. */
function ofThose(those: Because, isShort: boolean) {
  const { part, part_before, share_before } = those
  const isAlike =
    Boolean(share_before) && Math.abs(those.share - share_before!) <= ALIKE * share_before!
  const [now, then] = apart(part, part_before)
  const before = (none: string) =>
    part_before >= 0.005 ? then : part_before ? `almost ${none}` : none
  const [share, usual] = apart(those.share, those.elsewhere)
  return {
    ...{ share, usual },
    /** ": 60%, against 25% before" */
    part: (unit: string, none: string) =>
      isShort ? '' : `: ${now}${unit}, against ${before(none)} before`,
    always: isAlike && !isShort ? ', as before' : '',
  }
}

/** Others do it more than before. They seldom end it, or often. */
function othersDoIt(one: ChangedStep, those: Because, about: About, isShort: boolean): Piece[] {
  const { share, usual, part, always } = ofThose(those, isShort)
  const isSeen = verbOf(one.start, 'done') === 'seen' // a page
  const [is, happens] = goesOn(one, about) ? ['is seen', 'happens'] : ['was seen', 'happened']
  const [start, end] = [eventName(one.start), eventName(one.end)]
  const place = placeOf(those.group, about)
  const more = `${start} ${isSeen ? is : happens} more often ${place}${part(' of the time', 'never')}`
  const led = those.share
    ? `led to ${end} ${share} of the time${always}, against ${usual}`
    : `never led to ${end}, against ${usual} of the time`
  return [
    `${capital(lately(one, about))}, ${more}. There, `,
    { text: people(those.people) },
    ` ${verbOf(one.start, 'did')} it, and it ${led} elsewhere.`,
  ]
}

/** Other new people come. They seldom come back, or often. */
function othersCome(one: ChangedReturn, those: Because, about: About, isShort: boolean): Piece[] {
  const { share, usual, part, always } = ofThose(those, isShort)
  // People are in a country, and they come from it.
  const from = placeOf(those.group, about).replace(/^in /, 'from ')
  const more = `more of them ${goesOn(one, about) ? 'come' : 'came'} ${from}${part('', 'none')}`
  const back = those.share ? capital(share) : 'None'
  return [
    `${capital(lately(one, about))}, ${more}. ${back} of these `,
    { text: people(those.people) },
    ` came back${always}, against ${usual} of the others.`,
  ]
}

const FEW = 3 // names in a sentence

/** What stopped with it, since when, and where these people may come from now. */
function elsewhere(one: SourceStopped, about: About): string {
  const { also, gained } = one
  const property = propertyNamed(Object.keys(one.group)[0], about.properties)
  const names = also.map((value) => saidValues(property, [value]).words)
  const others = names.length > FEW ? `${names.length} other ${property.label}s` : listed(names)
  const same = others && `It is the same for ${others}. `
  if (!gained)
    return `${same}It ${goesOn(one, about) ? 'has been' : 'was'} like this ${lately(one, about)}.`
  const { words: day } = daysOf({ from: one.from, to: one.from }, about.now)
  const more = `${count(gained.people)} more people a week came ${having(property, gained.value)}`
  const label = gained.value === null ? 'without their label' : 'with another label'
  return `${same}In the weeks after ${day}, ${more}: they may be the same, ${label}.`
}

export function titleOf(one: Break, about: About, isBetter = false): string {
  if (one.kind === 'step') return saidStep(one, about, isBetter)
  if (one.kind === 'return') return saidReturn(one, about, isBetter)
  if (one.kind === 'source') return saidSource(one, about)
  return whoLeft(one, about).join('')
}

/** Who did this, since when, and what explains it when it is known. */
function whoDid(one: ChangedStep | ChangedReturn, about: About, isShort: boolean): Piece[] {
  if (one.because)
    return one.kind === 'step'
      ? othersDoIt(one, one.because, about, isShort)
      : othersCome(one, one.because, about, isShort)
  const did = one.kind === 'step' ? didEvent(one.start) : 'came for the first time'
  const says = [`${capital(lately(one, about))}, `, { text: people(one.people) }, ` ${did}.`]
  // The title says what it was when there is nobody else.
  if (isShort || one.before === null || one.elsewhere === null) return says
  const before = percent(one.before)
  const was =
    one.kind === 'step'
      ? `it led to ${eventName(one.end)} within a day ${before} of the time`
      : `${before} came back`
  return [...says, ` Before, ${was}.`]
}

/** Since when, for how many people, and against what. */
export function detailOf(one: Break, about: About): string {
  if (one.kind === 'source') return elsewhere(one, about)
  if (one.kind === 'people')
    // Until the last day that is over: one of them can be back today.
    return `They came ${inDays(one.came, about)}, and not once ${inDays(one.away, about)}.`
  return whoDid(one, about, false)
    .map((piece) => (typeof piece === 'string' ? piece : piece.text))
    .join('')
}

/** The title and its detail in a few words, where the number of its people goes to them. */
export function saysOf(one: Break, about: About, isBetter = false): Piece[] {
  if (one.kind === 'people') {
    const [who, says] = whoLeft(one, about, inDays(one.came, about))
    return [{ text: who }, `${says}.`]
  }
  const title = `${titleOf(one, about, isBetter)}. `
  return one.kind === 'source'
    ? [title, elsewhere(one, about)]
    : [title, ...whoDid(one, about, true)]
}
