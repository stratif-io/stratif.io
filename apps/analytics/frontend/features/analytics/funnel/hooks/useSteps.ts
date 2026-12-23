import { useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useScope } from '@/features/question/hooks/useScope'
import { useEvents } from '@/features/question/hooks/useWarehouse'
import { suggestSteps } from '../steps'

export const WORD = 'events'

const placeOf = (connection: string | null) => `stratifio_funnel_${connection}`
const read = (steps: string | null) => steps?.split(',').filter(Boolean) ?? []

/**
 * The steps of the funnel: those of the address, else the last ones used on this connection, else
 * some that make sense. Undefined until we know the events, empty when they make no funnel.
 */
export function useSteps(): string[] | undefined {
  const { connection } = useScope()
  const [address] = useSearchParams()
  const { data: events } = useEvents()
  return useMemo(() => {
    const asked = read(address.get(WORD))
    if (asked.length > 1) return asked
    const last = read(localStorage.getItem(placeOf(connection)))
    const isThere = (step: string) => events?.some(({ name }) => name === step)
    return last.length > 1 && last.every(isThere) ? last : events && suggestSteps(events)
  }, [address, connection, events])
}

/** Starts from these steps next time, here and on the first page. */
export function useLastSteps(steps: string[] | undefined) {
  const { connection } = useScope()
  useEffect(() => {
    if (steps?.length) localStorage.setItem(placeOf(connection), steps.join())
  }, [connection, steps])
}
