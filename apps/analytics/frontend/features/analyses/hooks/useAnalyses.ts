import { useQuery } from '@tanstack/react-query'
import { fetchAnalyses } from '@/lib/api'
import { QUERY_STALE_TIME } from '@/lib/constants'

/** The standard analyses, as the server describes them. */
export function useAnalyses() {
  return useQuery({
    queryKey: ['analyses'],
    queryFn: fetchAnalyses,
    staleTime: QUERY_STALE_TIME.never,
  })
}
