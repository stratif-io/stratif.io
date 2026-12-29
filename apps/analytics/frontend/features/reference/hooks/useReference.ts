import { useQuery } from '@tanstack/react-query'
import { fetchReference } from '@/lib/api'
import { QUERY_STALE_TIME } from '@/lib/constants'

/** What the server says of its own addresses: it is the same until it starts again. */
export const useReference = () =>
  useQuery({
    queryKey: ['reference'],
    queryFn: fetchReference,
    staleTime: QUERY_STALE_TIME.never,
  })
