import { count, percent } from '@stratif-io/design-system'
import {
  differenceInCalendarDays,
  format,
  isSameYear,
  parseISO,
  startOfWeek,
  subDays,
} from 'date-fns'
import { against, daysOf, saidLine, verbs, type About } from '@/lib/thread'
import { people, size } from '@/lib/words'
import type {
  CountedDays,
  Days,
  FarDay,
  HabitChange,
  Stitch,
  Story,
  StoryMoment,
  ThreadLine,
} from '@/types'

/**
 * The words of the story of a period. Each number that can be clicked is the one of the thread that
 * it opens, and each sentence only says what the numbers say.
 */

/** Some words, or a number, with the stitches that keep its people. */
export type Piece = string | { text: string; sew: Stitch[] }

export interface Chapter {
  title: string
  says: Piece[]
  /** What the thread of its people says, once it is known. */
  adds: Piece[]
}

type Unit = Story['unit']

const OF_KIND: Record<Exclude<StoryMoment['kind'], 'now'>, string> = {
  start: 'the start',
  quiet: 'the calm',
  rise: 'the rise',
  fall: 'the drop',
  climb: 'the climb',
  slide: 'the decline',
  steady: 'steady',
  record: 'the record',
}

/** "June", "Jun 8", with the year when it is another one. A week has the name of its Monday. */
function first({ from }: Pick<Days, 'from'>, unit: Unit, now: Date) {
  const day = unit === 'week' ? startOfWeek(parseISO(from), { weekStartsOn: 1 }) : parseISO(from)
  const year = isSameYear(day, now) ? '' : unit === 'month' ? ' yyyy' : ', yyyy'
  return format(day, (unit === 'month' ? 'MMMM' : 'MMM d') + year)
}

/** "June", "Week of Jun 8", "May and June", "Sep 28 to Dec 20". */
function named(days: Days, unit: Unit, now: Date, parts = 1): string {
  const start = first(days, unit, now)
  if (parts === 1) return unit === 'week' ? `Week of ${start}` : start
  if (unit !== 'month') return `${start} to ${first({ from: days.to }, 'day', now)}`
  const end = first({ from: days.to }, unit, now)
  return `${start} ${parts === 2 ? 'and' : 'to'} ${end}`
}

/** "in June", "in the week before", "in the week of Jun 8". */
function then(before: Days, { from }: Days, unit: Unit, now: Date): string {
  if (unit === 'month') return `in ${first(before, unit, now)}`
  const isNext = before.to === format(subDays(parseISO(from), 1), 'yyyy-MM-dd')
  return isNext ? `in the ${unit} before` : `in the ${unit} of ${first(before, unit, now)}`
}

/** "twice", "2.3 times", "27 times". */
function times(ratio: number): string {
  const whole = Math.round(ratio)
  if (whole === 2 && Math.abs(ratio - whole) <= 0.1) return 'twice'
  const isWhole = ratio >= 10 || Math.abs(ratio - whole) <= 0.1
  return `${isWhole ? count(whole) : ratio.toFixed(1)} times`
}

/** "64% more", "twice as many", "50% fewer". */
function change(now: number, before: number): { words: string; than: 'than' | 'as' } {
  const ratio = now / before
  if (ratio >= 1.9) return { words: `${times(ratio)} as many`, than: 'as' }
  return { words: `${size(ratio - 1)} ${ratio < 1 ? 'fewer' : 'more'}`, than: 'than' }
}

/** The number of people of some days, and a click on it. */
const number = (many: number, sew: Stitch[]): Piece => ({ text: people(many), sew })
const ofThem = (many: number, sew: Stitch[]): Piece => ({ text: `${count(many)} of them`, sew })
export const only = ({ from, to }: Days): Stitch => ({ from, to })

/** What a moment says. `line` is what the server says of its people. */
export function chapterOf(
  moment: StoryMoment,
  { unit, moments }: Pick<Story, 'unit' | 'moments'>,
  about: About,
  line?: ThreadLine
): Chapter {
  const { now } = about
  const isCalm = moments.some(({ kind }) => kind === 'quiet')
  const kind = moment.kind === 'now' ? 'so far' : OF_KIND[moment.kind]
  const what = moment.kind === 'rise' && isCalm ? 'the take-off' : kind
  return {
    title: `${named(moment, unit, now, partsIn(moment, unit))}, ${what}`,
    says: sayOf(moment, unit, now),
    adds: addTo(moment, about, line),
  }
}

/** How many months there are in some days. Only two are named one by one. */
function partsIn({ from, to, kind }: StoryMoment, unit: Unit): number {
  if (!['quiet', 'steady', 'climb', 'slide'].includes(kind)) return 1
  const [start, end] = [parseISO(from), parseISO(to)]
  if (unit !== 'month') return differenceInCalendarDays(end, start) + 1
  return 12 * (end.getFullYear() - start.getFullYear()) + end.getMonth() - start.getMonth() + 1
}

function sayOf(moment: StoryMoment, unit: Unit, now: Date): Piece[] {
  switch (moment.kind) {
    case 'start': {
      const { before, words } = daysOf({ from: moment.first_day, to: moment.first_day }, now)
      return [
        `The first event was ${before}${before && ' '}${words}. `,
        number(moment.people, [only(moment)]),
        ` came that ${unit}${moment.is_record ? ', still the most' : ''}.`,
      ]
    }
    case 'quiet':
    case 'steady': {
      const { each, people: all } = moment
      if (!all) return ['Nobody came.']
      return [`About ${people(each)} a ${unit}. `, number(all, [only(moment)]), ' in all.']
    }
    case 'climb':
    case 'slide': {
      const { first, last } = moment
      return [
        'From ',
        number(first.people, [only(first)]),
        ` a ${unit} to `,
        { text: count(last.people), sew: [only(last)] },
        `, ${change(last.people, first.people).words}.`,
      ]
    }
    case 'now': {
      const days = differenceInCalendarDays(now, parseISO(moment.from)) + 1
      return [
        number(moment.people, [only(moment)]),
        ` in ${days === 1 ? 'one day' : `${days} days`}${moment.is_record ? ': already the record' : ''}.`,
      ]
    }
  }
  const { people: many, before, kind } = moment
  const when = before && then(before, moment, unit, now)
  if (!many) return [`Nobody came${before ? `, after ${count(before.people)} ${when}` : ''}.`]
  const who = number(many, [only(moment)])
  if (!before) return [who, `, the most in a ${unit}.`]
  if (!before.people) return [who, `, after nobody ${when}.`]
  const { words, than } = change(many, before.people)
  return [who, `, ${words} ${than} ${when}.${lasts(kind, moment.until, unit, now)}`]
}

function lasts(kind: string, until: Days | null | undefined, unit: Unit, now: Date): string {
  if (until === undefined) return ''
  const isRise = kind === 'rise'
  if (!until) return isRise ? ' It has not gone back since.' : ' It has not come back since.'
  const end = unit === 'week' ? `the week of ${first(until, unit, now)}` : first(until, unit, now)
  return ` It ${isRise ? 'holds' : 'lasts'} until ${end}.`
}

const ENOUGH = 50 // people: fewer always have something of their own, by chance

/** Whether the thread of its people has something to add. */
export function asksMore(moment: StoryMoment): boolean {
  if ('first' in moment || 'each' in moment) return false
  return moment.people >= ENOUGH && !moment.day
}

/**
 * The last day to look at, to say what sets these people apart. What makes a rise was not there
 * before. What comes next can have it too: a campaign lasts a few weeks.
 */
export const lastDayOf = ({ kind, to }: StoryMoment) => (kind === 'start' ? undefined : to)

/** The day that made it, or who these people are. What they do has its own sentence. */
function addTo(moment: StoryMoment, about: About, line?: ThreadLine): Piece[] {
  if ('first' in moment) return []
  if ('each' in moment) {
    const { day, empty_day: empty } = moment
    return [
      ...(day ? cameOn(day, `, ${times(day.people / day.usual)} ${usual(day)}`, about) : []),
      ...(day && empty ? [' '] : []),
      ...(empty ? fewCameOn(empty, about) : []),
    ]
  }
  const { day } = moment
  if (day && day.people === moment.people) return [] // they all came on this day: it is said
  if (day) return cameOn(day, day.is_record ? ', still the busiest day' : '', about)
  const looks = line?.looks.filter(({ property }) => property) ?? []
  const [best] = looks.sort((a, b) => b.lead - a.lead)
  const row = best?.rows.find((one) => one.stands_out)
  if (!line || !row || row.others === null) return []
  const did = saidLine([row.stitch], row.people, about).replace('of them ', '')
  const share = percent(row.people / line.people)
  const where = lastDayOf(moment) && 'before'
  return [
    ofThem(row.people, [only(moment), row.stitch]),
    ` ${did}: ${share}, ${against(row.others, line, about, { where })}.`,
  ]
}

/** "90 of them came on Feb 17, still the busiest day." */
function cameOn(day: CountedDays, more: string, { now }: About): Piece[] {
  const { before, words } = daysOf(day, now)
  return [ofThem(day.people, [only(day)]), ` came ${before}${before && ' '}${words}${more}.`]
}

/** "Only 90 of them came on Dec 8, against 1,200 on a usual Tuesday." */
function fewCameOn(day: FarDay, about: About): Piece[] {
  const [who, when] = cameOn(day, `, against ${count(day.usual)} on ${usual(day)}`, about)
  return day.people ? ['Only ', who, when] : ['Nobody', when]
}

const usual = ({ from }: Days) => `a usual ${format(parseISO(from), 'EEEE')}`

/** "Since March, 60% of the people saw /pricing, against 20% before: 900 people." */
export function changeOfHabit(change: HabitChange, unit: Unit, about: About): Piece[] {
  const { event, is_new, by_others, people: many, of, before } = change
  const did: Stitch = { did: event }
  const [verb] = verbs([did], about)
  const start = first(change, unit, about.now)
  if (!many) return [`Since ${start}, nobody ${verb}.`]
  const who = number(many, [only(change), did])
  const [share, usual] = [many / of, before.people / before.of]
  if (is_new) return [`New since ${start}: ${percent(share)} of the people ${verb}, `, who, '.']
  const more = share < usual ? 'More' : 'Fewer'
  const since = by_others
    ? `${more} people have come since ${start}, and ${percent(share)} of them ${verb}`
    : `Since ${start}, ${percent(share)} of the people ${verb}`
  return [`${since}, against ${percent(usual)} before: `, who, '.']
}

const NUMBERS = [
  ...['', 'one', 'two', 'three', 'four', 'five', 'six'],
  ...['seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'],
]
const MONTH = 365.25 / 12 // days

/** "twelve days", "seven weeks", "eight and a half months", "six years". */
function long(days: number): string {
  if (days < 21) return inWords(days, 'day')
  if (days < 70) return inWords(Math.round(days / 7), 'week')
  const months = days / MONTH
  if (months < 12) return inWords(half(months), 'month')
  const whole = Math.round(months)
  return whole < 24 ? inWords(whole, 'month') : inWords(half(whole / 12), 'year')
}

const half = (value: number) => Math.round(2 * value) / 2

function inWords(value: number, unit: string): string {
  const whole = Math.floor(value)
  const many = `${NUMBERS[whole] ?? whole}${value > whole ? ' and a half' : ''}`
  return `${many} ${unit}${value === 1 ? '' : 's'}`
}

/** The title of everything there is, from the first event to the last one. */
export const cameIn = (many: number, { from, to }: Days) =>
  `${people(many)} came in ${long(differenceInCalendarDays(parseISO(to), parseISO(from)) + 1)}`
