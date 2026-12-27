import { rangeBetween } from '@/lib/buckets'
import { clock, closer, periodOf, type Period } from '@/lib/period'
import type { Granularity } from '@/types'
import { useAsk } from './useAsk'

export type Zoom = ReturnType<typeof useZoom>

/**
 * Looks closer at some periods of a curve, given by the names of all of them: they become the
 * period of the question, seen by a shorter unit, unless the number is `never` counted by it. Back
 * returns to the former one.
 */
export function useZoom() {
  const ask = useAsk()
  return (names: string[], unit: Granularity, page: Period | null, never?: Granularity[]) =>
    (first: number, last: number) => {
      const now = clock()
      const range = rangeBetween(names[first], names[last], unit, page, now)
      ask({ range, unit: closer(unit, periodOf(range, now)!.days, never) })
    }
}
