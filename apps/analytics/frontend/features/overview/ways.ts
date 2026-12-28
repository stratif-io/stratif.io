import { PEOPLE } from '@/features/analytics/trends/measures'
import { wordsOf } from '@/features/analytics/funnel/steps'
import { propertyNamed } from '@/lib/conditions'
import type { About } from '@/lib/thread'
import type { Break, ChangedStep, Days, Stitch } from '@/types'
import { placeOf } from './breaks'

/** Another page about a break: its days, and its conditions with those of the page. */
interface Shown {
  days: Days
  filters: Record<string, string>
}
interface PageWay extends Shown {
  path: string
  words: Record<string, string | null>
  unit?: 'week'
}
interface ThreadWay extends Shown {
  thread: Stitch[]
}
export type Way = PageWay | ThreadWay

/** For a condition, "a|b" is one of two values. */
const isCut = ([, value]: [string, string]) => value.includes('|')
const conditions = (has: [string, string][]) => Object.fromEntries(has.filter((one) => !isCut(one)))
const daysOf = ({ from, to }: Days): Days => ({ from, to })
/** Those of the figure: what it was, then what it is. */
const seen = ({ weeks, to }: Exclude<Break, { kind: 'people' }>): Days => ({
  from: weeks[0].from,
  to,
})

/** The thread that starts with its number of people. Some breaks have none. */
export function wayTo(one: Break): ThreadWay | null {
  if (one.kind === 'source') return null
  if (one.kind === 'people') {
    const { came, away } = one
    const are = Object.entries(one.group).map(([is, value]): Stitch => ({ is, value }))
    const days = { from: came.from, to: away.to }
    return { days, filters: {}, thread: [came, ...are, { ...away, not: true }] }
  }
  // When others come, they are the ones to look at.
  const has = Object.entries(one.because?.group ?? one.group)
  if (one.kind === 'return') {
    const thread = has.map(([by, row]): Stitch => ({
      analysis: 'sources',
      count: 'New people',
      row,
      words: { by },
    }))
    return thread.length ? { days: daysOf(one), filters: {}, thread } : null
  }
  const whole = has.filter(isCut).map(([is, value]) => ({ is, value, event: one.start }))
  return { days: daysOf(one), filters: conditions(has), thread: [{ did: one.start }, ...whole] }
}

/** What comes after its words. */
export function nextOf(one: Break, about: Pick<About, 'properties'>): { label: string; way: Way } {
  if (one.kind === 'step') return funnelOf(one, about)
  if (one.kind === 'source') {
    const [by] = Object.keys(one.group)
    const words = { by, measure: PEOPLE.value }
    const way: PageWay = { path: '/trends', words, days: seen(one), filters: {}, unit: 'week' }
    return { label: 'See where people come from', way }
  }
  const way = wayTo(one)
  if (one.kind === 'people') return { label: 'Follow these people', way: way! }
  if (way) {
    const place = placeOf(one.because?.group ?? one.group, about)
    return { label: `Follow those ${place}`, way }
  }
  return {
    label: 'See when they stop coming back',
    way: { path: '/retention', words: {}, days: seen(one), filters: {}, unit: 'week' },
  }
}

/**
 * The funnel where this step is, with those who stop there next to the others. The last property
 * tells them apart, and the others have the first ones too: people with other versions, on Android.
 * Its label names this property: a person is once in a funnel, with the version of the first time.
 */
function funnelOf(one: ChangedStep, about: Pick<About, 'properties'>) {
  const has = Object.entries(one.because?.group ?? one.group)
  const split = has.find(isCut) ?? has[has.length - 1]
  const by = split && propertyNamed(split[0], about.properties).label
  const way: PageWay = {
    path: '/funnel',
    days: daysOf(one),
    filters: conditions(has.filter((one) => one !== split)),
    words: {
      ...wordsOf([{ name: one.start }, { name: one.end }]),
      ...(split && { by: split[0], group: split[1] }),
    },
  }
  return { label: `See how many people stop${by ? `, by ${by}` : ' there'}`, way }
}
