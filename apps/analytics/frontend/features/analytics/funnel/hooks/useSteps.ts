import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useScope } from '@/features/question/hooks/useScope'
import { daysAgo, useEvents } from '@/features/question/hooks/useWarehouse'
import { fetchFirstSteps } from '@/lib/api'
import { QUERY_STALE_TIME } from '@/lib/constants'

export const WORD = 'events'

const placeOf = (connection: string | null) => `stratifio_funnel_${connection}`
const read = (steps: string | null) => steps?.split(',').filter(Boolean) ?? []
const NONE: string[] = []

/** The way that most people take, in the last twelve months or else in all there is. */
function useFirstSteps(enabled: boolean) {
  const { connection } = useScope()
  const connection_id = connection ?? undefined
  const start_date = daysAgo(365)
  return useQuery({
    queryKey: ['first-steps', connection, start_date],
    queryFn: async () => {
      const recent = await fetchFirstSteps({ connection_id, start_date })
      return recent.length ? recent : fetchFirstSteps({ connection_id })
    },
    enabled: enabled && Boolean(connection),
    staleTime: QUERY_STALE_TIME.never,
  })
}

/**
 * The steps of the funnel: those of the address, else the last ones used on this connection, else
 * a way that most people take. Undefined until we know, empty when there is no such way. `query`
 * is what they wait for.
 */
export function useSteps() {
  const { connection } = useScope()
  const [address] = useSearchParams()
  const events = useEvents()
  const chosen = useMemo(() => {
    const asked = read(address.get(WORD))
    if (asked.length > 1) return asked
    const last = read(localStorage.getItem(placeOf(connection)))
    const isThere = (step: string) => events.data?.some(({ name }) => name === step)
    return last.length > 1 && last.every(isThere) ? last : undefined
  }, [address, connection, events.data])
  const isWay = events.data && events.data.length > 1
  const first = useFirstSteps(!chosen && Boolean(isWay))
  const found = isWay === false ? NONE : first.data
  return { steps: chosen ?? found, query: events.isSuccess ? first : events }
}

/** Starts from these steps next time, here and on the first page. */
export function useLastSteps(steps: string[] | undefined) {
  const { connection } = useScope()
  useEffect(() => {
    if (steps?.length) localStorage.setItem(placeOf(connection), steps.join())
  }, [connection, steps])
}
