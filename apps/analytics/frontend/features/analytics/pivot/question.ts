import { COLUMN } from '@/lib/buckets'
import { listed } from '@/lib/words'
import type { Granularity } from '@/types'
import type { Measure } from '../trends/measures'

/**
 * What the address asks for. Older versions had other words, and one of each: "measure" and
 * "breakdown".
 */
export function readPivot(address: URLSearchParams, unit: Granularity) {
  const names = (...words: string[]) =>
    words
      .map((word) => address.get(word))
      .find((names) => names !== null)
      ?.split(',')
      .filter(Boolean)
  const measures = names('measures', 'measure') ?? []
  const rows = names('rows') ?? [COLUMN[unit]]
  return {
    measures: measures.length ? measures : ['count_events', 'unique_users'],
    rows,
    columns: (names('columns', 'breakdown') ?? []).filter((name) => !rows.includes(name)),
  }
}

/** "How many {events, people and the average price}". */
export function saidMeasures(measures: Measure[]) {
  const words = measures.map(({ word, isLevel }, i) => {
    if (i === 0) return word
    if (isLevel) return `the ${word}`
    return measures[i - 1].isLevel ? `how many ${word}` : word
  })
  return { before: measures[0].before, words: listed(words) }
}
