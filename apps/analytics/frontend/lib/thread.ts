import { count, percent } from '@stratif-io/design-system'
import {
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  isSameYear,
  min,
  parseISO,
  startOfDay,
} from 'date-fns'
import type { Analysis, Stitch, ThreadLine, ThreadLook } from '@/types'
import { saidBehind } from './behind'
import {
  labelled,
  propertyNamed,
  saidValues,
  valueName,
  withArticle,
  type Property,
} from './conditions'
import { said } from './period'
import { capital, didEvent, doEvent, eventName, listed, people } from './words'

/**
 * The words of a thread. Under each number, a whole sentence that only says what is new:
 * "350 of them were in Iceland", "900 of them did not see /trends afterwards".
 */

/** What the words are about: the properties of the connection, the analyses, and today. */
export interface About {
  properties: Property[]
  analyses: Analysis[]
  now: Date
  /** The last day of the page. Nothing when it is today: what people do is not over. */
  until?: Date
}

/** Steps have an order. A period starts another one: only its days count from there. */
const isStep = (stitch: Stitch): stitch is Extract<Stitch, { did: string }> =>
  'did' in stitch && !stitch.not
export const isPeriod = (stitch: Stitch) => 'from' in stitch && !stitch.not
const stepsOf = (thread: Stitch[]) =>
  thread
    .slice(thread.map(isPeriod).lastIndexOf(true) + 1)
    .filter(isStep)
    .map(({ did }) => did)
const hasPath = (thread: Stitch[]) => stepsOf(thread).length > 0

/** What can be said of an event: where, when, on how many days. */
type Told = Extract<Stitch, { event?: string }>
const isTold = (stitch: Stitch): stitch is Told =>
  'is' in stitch || 'from' in stitch || 'days' in stitch
/** The event that it is said of: the last step of the thread, or one that it names. */
const eventOf = (stitch: Told, steps: string[] = []) =>
  'step' in stitch && stitch.step ? steps.at(-1) : stitch.event

/** After other events, a new one has to come later: it leaves out those who only did it before. */
export const isLater = (thread: Stitch[], next: Stitch[]) =>
  hasPath(thread) && !next.some(isPeriod) && next.some((stitch) => 'did' in stitch)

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
  about: About,
  { steps = [], by = '', named, one = false }: Around & { one?: boolean } = {}
): string {
  const { not } = stitch
  if ('did' in stitch) {
    const { before } = stitch
    const what = did(stitch.did, not, stitch.did === named)
    if (!steps.length) return what
    const again = steps.includes(stitch.did) ? ' again' : ''
    // "Before any": some of them never did the other one.
    if (before)
      return `${not ? '' : 'then '}${what}${again} before ${not ? '' : 'any '}${eventName(before)}`
    if (again) return `${not ? '' : 'then '}${what}${again}${not ? by : ''}`
    return not ? `${what}${by || ' afterwards'}` : `then ${what}`
  }
  if ('analysis' in stitch) {
    const are = saidBehind(stitch, about)
    return not ? `${one ? 'was' : 'were'} not among those who ${are}` : are
  }
  if ('is' in stitch && !stitch.event && !stitch.step)
    return being(stitch, propertyNamed(stitch.is, about.properties), one)
  if (isTold(stitch)) {
    // "On 6 days or less" says already that it is not on 7 days.
    const isNot = not && !('days' in stitch)
    const event = eventOf(stitch, steps)
    const came = isNot ? 'did not come' : 'came'
    return `${event ? did(event, isNot, event === named) : came} ${how(stitch, about)}`
  }
  if ('stopped' in stitch) {
    if (not) return 'went on'
    return by ? `did nothing else${by}` : 'stopped there'
  }
  if ('returned' in stitch) {
    if (!not) return `came back on another day${by}`
    return by ? `did not come back${by}` : 'came on a single day'
  }
  return not ? 'did more than one thing' : 'did a single thing'
}

/** "in Iceland", "in May", "on 7 days or more": it goes after "came", or after "did “signup”". */
function how(stitch: Told, about: About): string {
  if ('is' in stitch) {
    const words = having(propertyNamed(stitch.is, about.properties), stitch.value)
    return stitch.step ? `${words} the first time` : words
  }
  if ('from' in stitch) {
    const { before, words } = daysOf(stitch, about.now)
    return `${before} ${words}`.trim()
  }
  const { days, not } = stitch
  const less = days === 2 ? 'a single day' : `${days - 1} days or less`
  return `on ${not ? less : `${days} days or more`}`
}

/** "did “signup”", "did not see /demo". It is "it" when it has just been named. */
function did(event: string, not = false, isNamed = false): string {
  const said = not ? `did not ${doEvent(event)}` : didEvent(event)
  return isNamed ? said.replace(eventName(event), 'it') : said
}

/** What an event had: "in Iceland", "from github.com", "with plan Team". */
export function having(property: Property, value: string | null): string {
  const { category, label } = property
  if (value === null)
    return `${category === 'marketing' ? 'directly or from an unknown' : 'with no known'} ${label}`
  const before = placed(property, value)
  return before ? before + saidValues(property, [value]).words : `with ${labelled(property, value)}`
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
  return `${had} ${labelled(property, value)}`
}

/** What the stitches before one change in its words. */
interface Around {
  /** The events that it comes after. */
  steps?: string[]
  /** Until when. */
  by?: string
  /** The event that has just been named. */
  named?: string
}

const since = (before: Stitch[], about: About): Around => ({
  ...around(before),
  by: over(before, about),
})

function around(before: Stitch[]): Around {
  const last = before.at(-1)
  const named = last && ('did' in last ? last.did : 'event' in last ? last.event : undefined)
  return { steps: stepsOf(before), named }
}

/** " by Nov 30": the last of the days that count, once they are over. Nobody looked further. */
function over(before: Stitch[], { until, now }: About): string {
  const ends = before.flatMap((one) => ('from' in one && !one.not ? [parseISO(one.to)] : []))
  const last = startOfDay(min(until ? [...ends, until] : ends))
  return last < startOfDay(now) ? ` by ${said({ from: last, to: last }, now).words}` : ''
}

/** What these people did, were or had, from the first stitch to the last one. */
export function verbs(thread: Stitch[], about: About): string[] {
  const said: string[] = []
  thread.forEach((stitch, i) => {
    const last = thread[i - 1]
    const before = around(thread.slice(0, i))
    const did = last && isStep(last) && last.did
    // Who did it in Iceland did it: it is said once.
    if (did && !stitch.not && isTold(stitch) && eventOf(stitch, before.steps) === did)
      said.push(`${said.pop()} ${how(stitch, about)}`)
    else said.push(verb(stitch, about, before))
  })
  return said
}

const LONGEST = 90 // characters, in a sentence

/** "saw /demo and were in Iceland", after "those who". The first and the last ones, when it is long. */
export function saidWho(thread: Stitch[], about: About): string {
  const did = verbs(thread, about)
  const all = listed(did)
  return did.length > 2 && all.length > LONGEST ? `${did[0]} … and ${did.at(-1)}` : all
}

/** What follows the big number of the last line. */
export function saidLine(thread: Stitch[], number: number, about: About): string {
  const last = thread.at(-1)
  if (!last) return `${number === 1 ? 'person' : 'people'} came`
  return `of them ${verb(last, about, { ...since(thread.slice(0, -1), about), one: number === 1 })}`
}

/** The last two numbers in one sentence, or how many of all these people came back. */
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
    const again = verb({ returned: true }, about, since([], about))
    return `${people(last)} came, and ${back ? count(back.people) : 'none'} of them ${again}`
  }
  const before = thread.slice(0, -1)
  const said = (stitch: Stitch, one: boolean) =>
    verb(stitch, about, { ...since(before, about), one })
  const did = saidWho(before, about)
  const who = did && ` who ${did}`
  if (above === 1) return `The only person${who} ${said(last ? stitch : opposite(stitch), true)}`
  return `${last ? count(last) : 'None'} of the ${people(above)}${who} ${said(stitch, last === 1)}`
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
  const who = verb(opposite(split), about, since(thread.slice(0, at), about))
  return `of the ${count(others)} who ${who}`
}

/** How many of the others, next to a percentage: "against 2% in the other months". */
export function against(
  others: number,
  line: ThreadLine,
  about: About,
  {
    thread = [],
    where = elsewhere(line, thread, about),
  }: { thread?: Stitch[]; where?: string } = {}
) {
  const share = others / line.others
  const many = share === 0 ? 'none' : share < 0.005 ? 'almost none' : percent(share)
  return `against ${many} ${where}`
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
  const when = since(thread, about)
  if (kind === 'returned') {
    const back = rows.find(({ stitch }) => 'returned' in stitch && !stitch.not)
    if (!back) return `Nobody ${verb({ returned: true }, about, when)}`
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
  const did = also + verb(stitch, about, { ...when, one })
  const isUnknown = 'is' in stitch && stitch.value === null
  // The row itself says as much.
  const isPlain = isAll || !isAlone || isUnknown || rows.length === 1 || kind === 'returned'
  const isFair = others !== null && line.others > 0 && (Boolean(loud) || line.people >= FEW)
  if (next && (loud ? !isFair : isPlain)) return ''
  if (isFair) return `${who} ${did}, ${against(others, line, about, { thread })}`
  return `${who} ${did}${loud || isPlain ? '' : `, more than ${rest(look, stitch, about)}`}`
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
  if ('analysis' in stitch) return 'The others'
  if ('did' in stitch) return `Without ${rowName(stitch, about)}`
  if ('from' in stitch) {
    // They came on these days, and did something else.
    if (stitch.event) return `Without ${stitch.event}`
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
  return 'did' in stitch || 'stopped' in stitch ? 'events' : null
}

export function lookName({ kind, property }: ThreadLook, { properties }: About): string {
  if (property) return capital(propertyNamed(property, properties).label)
  return { next: 'Afterwards', events: 'Events', time: 'Time', returned: 'Return' }[kind as 'next']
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
