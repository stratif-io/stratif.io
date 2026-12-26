import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import { clock } from '@/lib/period'
import type { Analysis } from '@/types'
import { behind, daysOf, type Shown } from '../answer'

/** What opens the thread of the people behind a number of the answer. */
export type Doors = (row: number, column: number) => (() => void) | undefined

export function useDoors(analysis: Analysis, shown?: Shown): Doors {
  const { range } = useScope()
  const { sewIn } = useFollow({ every: true })
  return (row, column) => {
    const people = shown && behind(analysis, shown, row, column)
    if (!people) return undefined
    return () => sewIn(daysOf(shown, row, column, range, clock()), people)
  }
}
