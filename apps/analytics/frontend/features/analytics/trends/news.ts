import { mean, median, sum } from '@/lib/numbers'
import { changeOf } from '@/lib/words'

/** What is worth a look in numbers over time. Only the units that are whole can tell. */
interface Numbers {
  /** The biggest values first. */
  series: { name: string; values: number[] }[]
  /** Everything together. */
  all: number[]
  /** The places of the whole units. */
  whole: number[]
  /** Each value is a number of things. */
  isCount: boolean
}

// Standard errors. High: among many units and several values, chance alone moves one.
const SURE = 3

/** How far two numbers of things are, in standard errors: chance moves each root by a half. */
const farther = (one: number, other: number) => 2 * (Math.sqrt(one) - Math.sqrt(other))

/** How much the mean of a few numbers can be wrong, squared. */
const doubt = (values: number[]) =>
  sum(values.map((value) => (value - mean(values)) ** 2)) / (values.length - 1) / values.length

const SEEN = 7 // values that have a place of their own on a large screen

const BIG = 0.08 // smaller jumps happen every week
const USUAL = 5 // times what a number that is no count gains or loses all the time
const HOLE = 4 // units: what comes back after more than that is news

/** The unit that gained the most on the one before, without what only comes back. */
export function jumpOf({ all, whole, isCount }: Omit<Numbers, 'series'>) {
  const gain = (at: number) => all[at] - all[at - 1]
  const next = whole.filter((at, k) => at - 1 === whole[k - 1])
  const usual = median(next.map((at) => Math.abs(gain(at))))
  const isLuck = (at: number) =>
    isCount
      ? farther(all[at], all[at - 1]) < SURE * Math.SQRT2 // both can be wrong
      : gain(at) < USUAL * usual
  /** Most of what it gains was already there, before a hole. */
  const isBack = (at: number) =>
    all[at] - Math.max(...all.slice(Math.max(0, at - HOLE), at)) < gain(at) / 2
  const [best] = next
    .map((at) => ({ at, size: changeOf(all[at], all[at - 1]) ?? 0 }))
    .filter(({ at, size }) => size > BIG && !isLuck(at) && !isBack(at))
    .sort((a, b) => b.size - a.size)
  return best as { at: number; size: number } | undefined
}

const ENOUGH = 6 // units, to know what is usual
const FAR = 0.25 // of everything there is in a usual unit

/**
 * The unit where a value goes far over its usual share of the whole. Its share, so that a unit
 * where everything is big says nothing of anybody.
 */
export function outlierOf({ series, all, whole, isCount }: Numbers) {
  if (whole.length < ENOUGH) return undefined
  const far = FAR * median(whole.map((i) => all[i]))
  const [best] = series
    .slice(0, SEEN)
    .map(({ name, values }) => {
      const share = median(whole.map((i) => (all[i] ? values[i] / all[i] : 0)))
      const extra = (i: number) => values[i] - share * all[i]
      const at = whole.reduce((a, b) => (extra(b) > extra(a) ? b : a))
      // The units next to it are the same story.
      const others = whole.filter((i) => Math.abs(i - at) > 1)
      const elsewhere = Math.max(...others.map(extra))
      // Far from nothing, at least twice what is usual, and twice any other time.
      const isFar = extra(at) >= Math.max(far, values[at] / 2, 2 * elsewhere)
      const expected = Math.max(share * all[at], mean(others.map((i) => values[i])))
      const isLuck = isCount && farther(values[at], expected) < SURE
      const usual = median(whole.map((i) => values[i]))
      return { name, at, value: values[at], usual, extra: extra(at), isNews: isFar && !isLuck }
    })
    .filter(({ isNews }) => isNews)
    .sort((a, b) => b.extra - a.extra)
  return best as (typeof best & object) | undefined
}

const SIDE = 3 // units at each end, to know how much they differ from one another
const MOVED = 8 // points

/**
 * The value whose share has moved the most, when the units of each end agree on it: `units` of
 * them at each end.
 */
export function movedOf({ series, all, whole, isCount }: Numbers) {
  const known = whole.filter((i) => all[i])
  const third = Math.floor(known.length / 3)
  if (third < SIDE) return undefined
  const things = [known.slice(0, third), known.slice(-third)].map((end) =>
    sum(end.map((i) => all[i]))
  )
  const [best] = series
    .slice(0, SEEN)
    .map(({ name, values }) => {
      const shares = known.map((i) => values[i] / all[i])
      const [first, last] = [shares.slice(0, third), shares.slice(-third)]
      const [from, to] = [mean(first), mean(last)]
      const both = mean([from, to])
      const luck = isCount ? both * (1 - both) * (1 / things[0] + 1 / things[1]) : 0
      const error = Math.sqrt(Math.max(luck, doubt(first) + doubt(last)))
      const isSure = Math.abs(to - from) > SURE * error
      const points = Math.round(100 * Math.abs(to - from))
      return { name, from, to, units: third, points, isSure }
    })
    .filter(({ isSure, points }) => isSure && points >= MOVED)
    .sort((a, b) => b.points - a.points)
  return best as (typeof best & object) | undefined
}
