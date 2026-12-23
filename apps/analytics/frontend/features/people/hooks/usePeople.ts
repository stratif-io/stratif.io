import { useEffect, useState } from 'react'
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import { useScope } from '@/features/question/hooks/useScope'
import { fetchUserEvents, fetchUserList } from '@/lib/api'
import { QUERY_STALE_TIME } from '@/lib/constants'

const PEOPLE = 50 // in one answer
const EVENTS = 500 // the most the server gives at once
const PAUSE = 250 // milliseconds after the last letter

/** What was typed, once the fingers rest: a warehouse is not asked at every letter. */
function useRested(text: string): string {
  const [rested, setRested] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setRested(text), PAUSE)
    return () => clearTimeout(timer)
  }, [text])
  return rested
}

/** Who was here, the last ones first, and whose name has these letters. */
export function usePeople(typed: string) {
  const { asked } = useScope()
  const search = useRested(typed.trim())
  const query = useInfiniteQuery({
    queryKey: ['people', asked, search],
    queryFn: async ({ pageParam: offset }) => ({
      ...(await fetchUserList(
        { ...asked, search, limit: PEOPLE, offset },
        { meta: { cardName: 'People', querySnippet: search || 'the last ones' } }
      )),
      search,
    }),
    initialPageParam: 0,
    getNextPageParam: ({ total }, pages) =>
      pages.length * PEOPLE < total ? pages.length * PEOPLE : undefined,
    enabled: Boolean(asked.connection_id),
    placeholderData: keepPreviousData,
  })
  const first = query.data?.pages[0]
  return {
    ...query,
    people: query.data?.pages.flatMap(({ data }) => data),
    total: first?.total,
    /** What these people were found with: the next ones may still be on their way. */
    search: first?.search,
  }
}

/** All that somebody did, whatever the period, the last event first. */
export function useEventsOf(person: string) {
  const { connection } = useScope()
  return useInfiniteQuery({
    queryKey: ['events-of', connection, person],
    queryFn: ({ pageParam: offset }) =>
      fetchUserEvents(
        { user_id: person, limit: EVENTS, offset, connection_id: connection ?? undefined },
        { meta: { cardName: 'People', querySnippet: person } }
      ),
    initialPageParam: 0,
    getNextPageParam: ({ data }, pages) =>
      data.length < EVENTS ? undefined : pages.length * EVENTS,
    enabled: Boolean(connection),
    staleTime: QUERY_STALE_TIME.default,
  })
}
