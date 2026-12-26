import { count, percent } from '@stratif-io/design-system'
import { endOfMonth, format, isSameDay, isSameMonth, isSameYear, parseISO } from 'date-fns'
import type { Stitch, ThreadLine, ThreadLook } from '@/types'
import { propertyNamed, saidValues, valueName, withArticle, type Property } from './conditions'
import { said } from './period'
import { capital, people } from './words'

/**
 * The words of a thread. Under each number, a whole sentence that only says what is new:
 * "350 of them were in Iceland", "900 of them did not see /trends afterwards".
 */

/** What the words are about: the properties of the connection, and today. */
export interface About {
  properties: Property[]
  now: Date
}

/** Steps have an order. A period starts another one: only its days count from there. */
const isStep = (stitch: Stitch) => 'did' in stitch && !stitch.not
const isPeriod = (stitch: Stitch) => 'from' in stitch && !stitch.not
const hasPath = (thread: Stitch[]) =>
  thread.slice(thread.map(isPeriod).lastIndexOf(true) + 1).some(isStep)

const LONGEST = 80 // characters of an address in a sentence
const short = (text: string) => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text)
/** Many tools name the event of a page by its address. */
const isPage = (event: string) => /^\S*\/\S*$/.test(event)

/** "in November", "on Apr 21", "between Dec 1 and Dec 20". */
export function daysOf({ from, to }: { from: string; to: string }, now: Date) {
  const [first, last] = [parseISO(from), parseISO(to)]
  const isMonth =
    first.getDate() === 1 &&
    isSameMonth(first, last) &&
    (isSameDay(last, endOfMonth(first)) || isSameDay(last, now))
  if (!isMonth) return said({ from: first, to: last }, now)
  return { before: 'in', words: format(first, isSameYear(first, now) ? 'MMMM' : 'MMMM yyyy') }
}

/** What these people did, were or had: it goes after "350 of them" and after "people who". */
function verb(
  stitch: Stitch,
  { properties, now }: About,
  { after = false, one = false }: { after?: boolean; one?: boolean } = {}
): string {
  const { not } = stitch
  if ('did' in stitch) {
    const [done, undone] = isPage(stitch.did) ? ['saw', 'see'] : ['did', 'do']
    const event = isPage(stitch.did) ? short(stitch.did) : `“${short(stitch.did)}”`
    if (not) return `did not ${undone} ${event}${after ? ' afterwards' : ''}`
    return `${after ? 'then ' : ''}${done} ${event}`
  }
  if ('is' in stitch) return being(stitch, propertyNamed(stitch.is, properties), one)
  if ('from' in stitch) {
    const { before, words } = daysOf(stitch, now)
    return `${not ? 'did not come' : 'came'} ${before} ${words}`.replace('  ', ' ')
  }
  if ('stopped' in stitch) return not ? 'went on' : 'stopped there'
  if ('returned' in stitch) return not ? 'came on a single day' : 'came back on another day'
  return not ? 'did more than one thing' : 'did a single thing'
}

function being(
  { value, not }: { value: string | null; not?: boolean },
  property: Property,
  one: boolean
): string {
  const { category, label } = property
  const [has, had] = [one ? 'has' : 'have', not ? 'did not have' : 'had']
  if (value === null) {
    if (category === 'marketing')
      return not ? `came from a known ${label}` : `came directly or from an unknown ${label}`
    return `${has} ${not ? 'a' : 'no'} known ${label}`
  }
  const { before, words } = saidValues(property, [value])
  if (before === 'in' || before === 'on')
    return `${one ? 'was' : 'were'} ${not ? 'not ' : ''}${before} ${words}`
  if (before === 'from') return `${not ? 'did not come' : 'came'} from ${words}`
  return `${had} ${label} ${words}`
}

/** What these people did, were or had, from the first stitch to the last one. */
export const verbs = (thread: Stitch[], about: About) =>
  thread.map((stitch, i) => verb(stitch, about, { after: hasPath(thread.slice(0, i)) }))

/** What follows the big number of the last line. */
export function saidLine(thread: Stitch[], number: number, about: About): string {
  const last = thread.at(-1)
  if (!last) return `${number === 1 ? 'person' : 'people'} came`
  const after = hasPath(thread.slice(0, -1))
  return `of them ${verb(last, about, { after, one: number === 1 })}`
}

/** The last two lines in one sentence, or how many of all these people came back. */
export function title(
  thread: Stitch[],
  counts: number[],
  about: About,
  looks: ThreadLook[] = []
): string {
  const [last, above] = [counts.at(-1) ?? 0, counts.at(-2)]
  const stitch = thread.at(-1)
  if (!stitch || above === undefined) {
    const days = looks.find(({ kind }) => kind === 'returned')?.rows
    if (!days || last < 2) return `${people(last)} came`
    const back = days.find((row) => !row.stitch.not)
    return `${people(last)} came, and ${back ? count(back.people) : 'none'} of them came back on another day`
  }
  const who = thread.at(-2)
  const all = `the ${people(above)}${who ? ` who ${verb(who, about)}` : ''}`
  const what = verb(stitch, about, { after: hasPath(thread.slice(0, -1)), one: last === 1 })
  return `${last ? count(last) : 'None'} of ${all} ${what}`
}

/**
 * The people to compare with: "in the other months", "of the 120 others". These are the ones that
 * the last choice left out, or it says who they are.
 */
function elsewhere({ split, others }: ThreadLine, thread: Stitch[], about: About): string {
  if (split && 'from' in split) {
    const { before } = daysOf(split, about.now)
    if (before === 'in') return 'in the other months'
    return before === 'between' ? 'the rest of the time' : 'on the other days'
  }
  const at = thread.findIndex((stitch) => split && idOf(stitch) === idOf(split))
  if (!split || at === thread.length - 1) return `of the ${count(others)} others`
  const after = hasPath(thread.slice(0, at))
  return `of the ${count(others)} who ${verb(opposite(split), about, { after })}`
}

/** How many of the others, next to a percentage. */
function against(share: number): string {
  if (share === 0) return 'none'
  return share < 0.005 ? 'almost none' : percent(share)
}

const FEW = 5 // people: under this, a percentage says less than a number
const part = (some: number, all: number) =>
  all < FEW ? `${some} of the ${all}` : capital(percent(some / all))

/**
 * What a look says of the people of a line, in one sentence. Once the thread goes on with some of
 * them, `next`, it only has to say what is remarkable about these ones.
 */
export function finding(
  look: ThreadLook,
  line: ThreadLine,
  about: About,
  thread: Stitch[] = [],
  next?: Stitch
): string {
  const { rows, kind } = look
  if (!line.people) return 'Nobody did this'
  if (kind === 'returned') {
    const back = rows.find(({ stitch }) => 'returned' in stitch && !stitch.not)
    if (!back) return 'Nobody came back on another day'
  }
  const loud = rows.find((row) => row.stands_out)
  const first =
    loud ??
    (kind === 'returned'
      ? rows.find(({ stitch }) => !stitch.not)
      : [...rows].sort((a, b) => b.people - a.people)[0])
  if (!first) return kind === 'events' ? 'Nobody did anything else' : 'Nobody has said it'

  const { stitch, others } = first
  if (next && idOf(next) !== idOf(stitch)) return ''
  const isAlone = !rows.some((row) => row !== first && row.people >= first.people)
  const isAll = first.people === line.people
  const one = first.people === 1
  const who = !isAll ? part(first.people, line.people) : one ? 'This person' : 'All of them'
  const also = kind === 'events' && thread.some(isStep) ? 'also ' : ''
  const did = also + verb(stitch, about, { after: hasPath(thread), one })
  if (loud && others !== null && line.others)
    return `${who} ${did}, against ${against(others / line.others)} ${elsewhere(line, thread, about)}`
  // The row itself says as much.
  const isUnknown = 'is' in stitch && stitch.value === null
  if (loud || isAll || !isAlone || isUnknown || rows.length === 1 || kind === 'returned')
    return next ? '' : `${who} ${did}`
  return `${who} ${did}, more than ${rest(look, stitch, about)}`
}

/** "in any other country", "any other event". */
function rest({ kind }: ThreadLook, stitch: Stitch, { properties, now }: About): string {
  if (kind === 'time' && 'from' in stitch) {
    const { before } = daysOf(stitch, now)
    return before === 'in' ? 'in any other month' : 'at any other time'
  }
  if (!('is' in stitch)) return 'any other event'
  const property = propertyNamed(stitch.is, properties)
  return `${placed(property, stitch.value)}any other ${property.label}`
}

/** "in ", "on ", "from ": the small word in front of a value, when it says where people are. */
function placed(property: Property, value: string | null): string {
  const { before } = saidValues(property, [value ?? ''])
  return ['in', 'on', 'from'].includes(before) ? `${before} ` : ''
}

/** What has to be known to read the rows of a look. */
export function noteOf({ kind, rows, values }: ThreadLook, people: number): string | undefined {
  const all = rows.reduce((sum, row) => sum + row.people, 0)
  const said = [
    values > rows.length && `Only the top ${rows.length} are here, out of ${count(values)}.`,
    kind === 'property' && all > people && 'Some of them are in several rows.',
  ]
  return said.filter(Boolean).join(' ') || undefined
}

/** The people of a row, in its list. */
export function rowName(stitch: Stitch, about: About): string {
  const { properties, now } = about
  if ('did' in stitch) return stitch.did
  if ('is' in stitch) {
    const name = valueName(propertyNamed(stitch.is, properties), stitch.value)
    return stitch.value === null ? capital(name) : name
  }
  if (!('from' in stitch)) return capital(verb(stitch, about))
  const { before, words } = daysOf(stitch, now)
  const isNow = before === 'in' && isSameDay(parseISO(stitch.to), now)
  return isNow ? `${words} so far` : capital(words.replace(' and ', ' to '))
}

/** The people that a row leaves out. Nothing when they have a row of their own. */
export function restName(stitch: Stitch, about: About): string | undefined {
  if ('returned' in stitch || 'once' in stitch) return undefined
  if ('did' in stitch) return `Without ${rowName(stitch, about)}`
  if ('from' in stitch) {
    const { before, words } = daysOf(stitch, about.now)
    return `Not ${before}${before && ' '}${words}`
  }
  if ('is' in stitch) {
    const property = propertyNamed(stitch.is, about.properties)
    const isPlace = property.category === 'marketing'
    if (stitch.value === null) return `${isPlace ? 'From' : 'With'} a known ${property.label}`
    return `Not ${placed(property, stitch.value)}${withArticle(rowName(stitch, about))}`
  }
  return capital(verb(opposite(stitch), about))
}

/** The part that the row leaves out. */
export const opposite = ({ not, ...stitch }: Stitch): Stitch =>
  (not ? stitch : { ...stitch, not: true }) as Stitch

/** The name of a choice, however its address was written. */
export const idOf = (stitch: Stitch) =>
  JSON.stringify(
    Object.entries(stitch)
      .filter(([, said]) => said !== false)
      .sort(([a], [b]) => (a < b ? -1 : 1))
  )

const OF_PROPERTY = 'by-'
export const lookOfProperty = (name: string) => OF_PROPERTY + name
export const propertyOf = (look: string | null) =>
  look?.startsWith(OF_PROPERTY) ? look.slice(OF_PROPERTY.length) : null

/** What came next is what they did, from there. */
export const lookId = ({ kind, property }: Pick<ThreadLook, 'kind' | 'property'>) =>
  property ? lookOfProperty(property) : kind === 'next' ? 'events' : kind

/** The look that has this stitch among its rows. */
export function lookOf(stitch: Stitch): string | null {
  if ('is' in stitch) return lookOfProperty(stitch.is)
  if ('from' in stitch) return 'time'
  if ('returned' in stitch) return 'returned'
  return 'once' in stitch ? null : 'events'
}

export function lookName({ kind, property }: ThreadLook, { properties }: About): string {
  if (property) return capital(propertyNamed(property, properties).label)
  return { next: 'Next step', events: 'Events', time: 'Time', returned: 'Return' }[kind as 'next']
}

/** How many people a stitch keeps, when the rows of its line already say it. */
export function countAfter({ people, looks }: ThreadLine, stitch: Stitch): number | null {
  const rows = looks.flatMap((look) => look.rows)
  const kept = (one: Stitch) => rows.find((row) => idOf(row.stitch) === idOf(one))?.people
  const rest = kept(opposite(stitch))
  return kept(stitch) ?? (rest === undefined ? null : people - rest)
}

export const writeThread = (thread: Stitch[]) => (thread.length ? JSON.stringify(thread) : null)

export const readThread = (text: string | null) => readList<Stitch>(text)

/** The server says what is wrong in each one. What is not a list of them has none. */
export function readList<T extends object>(text: string | null): T[] {
  try {
    const list: unknown = JSON.parse(text || '[]')
    const isList = Array.isArray(list) && list.every((one) => one && typeof one === 'object')
    return isList ? list : []
  } catch {
    return []
  }
}
