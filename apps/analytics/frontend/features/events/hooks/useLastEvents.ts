import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { fetchRawEvents } from '@/lib/api'
import { FIRST } from '../columns'

export const PAGE = 50 // events
export const MOST = 1000 // events in one answer of the server
export const SORT = 'sort'

/** As the server takes it. */
export interface Sort {
  sort_field: string
  sort_order: 'asc' | 'desc'
}

const LAST_FIRST: Sort = { sort_field: 'timestamp', sort_order: 'desc' }

/** "-user_id" is by person, from Z to A. */
export const sortWord = ({ sort_field, sort_order }: Sort) =>
  `${sort_order === 'desc' ? '-' : ''}${sort_field}`

function readSort(word: string | null): Sort {
  const sort_field = word?.replace('-', '') ?? ''
  if (!FIRST.includes(sort_field)) return LAST_FIRST
  return { sort_field, sort_order: word?.startsWith('-') ? 'desc' : 'asc' }
}

/** The order after a click on a column: its own first, then the other way round. */
export function nextSort(now: Sort, column: string): string | null {
  const natural = column === LAST_FIRST.sort_field ? 'desc' : 'asc'
  const opposite = now.sort_order === 'desc' ? 'asc' : 'desc'
  const word = sortWord({
    sort_field: column,
    sort_order: now.sort_field === column ? opposite : natural,
  })
  return word === sortWord(LAST_FIRST) ? null : word
}

/** One page of the events of the question, and always the last ones: they are the answer. */
export function useLastEvents() {
  const { asked } = useScope()
  const [address] = useSearchParams()
  const { pathname, search, state } = useLocation()
  const navigate = useNavigate()
  // The page number is not a word of the question: another question starts at its first page.
  const page: number = state?.page ?? 1
  const sort = readSort(address.get(SORT))
  return {
    last: useEvents(LAST_FIRST, 1),
    shown: useEvents(sort, page),
    sort,
    page,
    turnTo: (page: number) => navigate(pathname + search, { replace: true, state: { page } }),
    /** As many of them as the server gives at once, to take away. */
    fetchMost: () =>
      fetchRawEvents(
        { ...asked, ...sort, limit: MOST },
        { meta: { cardName: 'Events', querySnippet: 'to download' } }
      ),
  }
}

function useEvents(sort: Sort, page: number) {
  return useAnswer('events', [sort, page], async (asked) => ({
    ...(await fetchRawEvents(
      { ...asked, ...sort, limit: PAGE, offset: (page - 1) * PAGE },
      { meta: { cardName: 'Events', querySnippet: page > 1 ? `page ${page}` : 'the last ones' } }
    )),
    /** Which page this is, while the next one is on its way. */
    place: `${sortWord(sort)} ${page}`,
  }))
}
