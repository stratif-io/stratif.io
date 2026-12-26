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
}

const SEEN = 7 // values that have a place of their own on a large screen

const BIG = 0.08 // smaller jumps happen every week

/** The unit that gained the most on the one before. */
export function jumpOf({ all, whole }: Omit<Numbers, 'series'>) {
  const [best] = whole
    .slice(1)
    .map((at) => ({ at, size: changeOf(all[at], all[at - 1]) ?? 0 }))
    .filter(({ size }) => size > BIG)
    .sort((a, b) => b.size - a.size)
  return best as { at: number; size: number } | undefined
}

const ENOUGH = 6 // units, to know what is usual
const FAR = 0.25 // of everything there is in a usual unit

/**
 * The unit where a value goes far over its usual share of the whole. Its share, so that a unit
 * where everything is big says nothing of anybody.
 */
export function outlierOf({ series, all, whole }: Numbers) {
  if (whole.length < ENOUGH) return undefined
  const far = FAR * median(whole.map((i) => all[i]))
  const [best] = series
    .slice(0, SEEN)
    .map(({ name, values }) => {
      const share = median(whole.map((i) => (all[i] ? values[i] / all[i] : 0)))
      const extra = (i: number) => values[i] - share * all[i]
      const at = whole.reduce((a, b) => (extra(b) > extra(a) ? b : a))
      // The units next to it are the same story.
      const elsewhere = Math.max(...whole.filter((i) => Math.abs(i - at) > 1).map(extra))
      // Far from nothing, at least twice what is usual, and twice any other time.
      const isFar = extra(at) >= Math.max(far, values[at] / 2, 2 * elsewhere)
      const usual = median(whole.map((i) => values[i]))
      return { name, at, value: values[at], usual, extra: extra(at), isFar }
    })
    .filter(({ isFar }) => isFar)
    .sort((a, b) => b.extra - a.extra)
  return best as (typeof best & object) | undefined
}

const SIDE = 3 // units at each end, to know how much they differ from one another
const MOVED = 8 // points
// Standard errors. High: among several values, chance alone moves one.
const SURE = 3

/** How much the mean of a few numbers can be wrong, squared. */
const doubt = (values: number[]) =>
  sum(values.map((value) => (value - mean(values)) ** 2)) / (values.length - 1) / values.length

/** The value whose share has moved the most, when the units of each end agree on it. */
export function movedOf({ series, all, whole }: Numbers) {
  const known = whole.filter((i) => all[i])
  const third = Math.floor(known.length / 3)
  if (third < SIDE) return undefined
  const [best] = series
    .slice(0, SEEN)
    .map(({ name, values }) => {
      const shares = known.map((i) => values[i] / all[i])
      const [first, last] = [shares.slice(0, third), shares.slice(-third)]
      const [from, to] = [mean(first), mean(last)]
      const isSure = Math.abs(to - from) > SURE * Math.sqrt(doubt(first) + doubt(last))
      return { name, from, to, points: Math.round(100 * Math.abs(to - from)), isSure }
    })
    .filter(({ isSure, points }) => isSure && points >= MOVED)
    .sort((a, b) => b.points - a.points)
  return best as (typeof best & object) | undefined
}
