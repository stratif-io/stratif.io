import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { peopleBefore, readPeople, writePeople } from '@/lib/people'
import { clock, dates, earlier, periodOf, type Period } from '@/lib/period'
import { readScope, type Scope } from '@/lib/scope'
import { useAppStore } from '@/stores'

/** What the server is asked about, in its own words. */
export interface Asked {
  connection_id?: string
  start_date?: string
  end_date?: string
  filters: Scope['filters']
  people?: string
}

/** The scope the next question starts from. */
export function lastScope(state = useAppStore.getState()): Scope {
  return {
    connection: state.activeConnectionId,
    range: state.dateRange,
    unit: state.granularity,
    filters: state.activeFilters,
    people: state.people,
  }
}

/** Where, when, with which conditions and about whom this page asks: what its address says. */
export function useScope() {
  const [address] = useSearchParams()
  const last = useAppStore(useShallow(lastScope))
  return useMemo(() => {
    const scope = readScope(address, last)
    const now = clock()
    const period = periodOf(scope.range, now)
    const ask = (when: Period | null, people: string | null): Asked => ({
      connection_id: scope.connection ?? undefined,
      ...dates(when),
      filters: scope.filters,
      people: people ?? undefined,
    })
    const before = period && peopleBefore(readPeople(scope.people), period, now)
    return {
      ...scope,
      period,
      asked: ask(period, scope.people),
      /**
       * The same, one period earlier. Whether the warehouse goes that far is another matter. There
       * is none for people who can be compared with nobody.
       */
      askedBefore: before && ask(earlier(period), writePeople(before)),
    }
  }, [address, last])
}
