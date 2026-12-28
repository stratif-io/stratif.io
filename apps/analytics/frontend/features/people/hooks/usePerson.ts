import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useScope } from '@/features/question/hooks/useScope'
import { fetchUserList } from '@/lib/api'
import type { usePeople } from './usePeople'

const WORD = 'person'

/** Whether the question finds them. The list only starts with some of those that it finds. */
function useIsThere(person: string | null, isAsked: boolean) {
  const { asked } = useScope()
  const { filters } = asked
  const theirs = { ...asked, filters: { ...filters, user_id: person }, limit: 1 }
  const { data } = useQuery({
    queryKey: ['is-there', asked, person],
    queryFn: () =>
      fetchUserList(theirs, { meta: { cardName: 'People', querySnippet: person ?? '' } }),
    // A condition on the people names them: the list has them, or they are left out.
    enabled: isAsked && !filters.user_id,
  })
  return filters.user_id ? false : data && data.total > 0
}

/**
 * Who the page shows: the person of its address, or else the first one of the list. When another
 * question leaves them out, the first one that it finds takes their place.
 */
export function usePerson(list: ReturnType<typeof usePeople>) {
  const [address] = useSearchParams()
  const ask = useAsk()
  const question = JSON.stringify(useScope().asked)
  const asked = address.get(WORD)

  const first = list.people?.[0]?.user_id
  const isListed = list.people?.some(({ user_id }) => user_id === asked)
  const [shown, setShown] = useState<{ question: string; asked: string | null }>()
  // The person of a link can be anybody: they are shown, in the list or not.
  const isSameOne = shown?.asked === asked && shown.question !== question
  const isInDoubt = isSameOne && !list.isPlaceholderData && Boolean(first) && !isListed
  const isThere = useIsThere(asked, isInDoubt)
  useEffect(() => {
    if (!first || list.isPlaceholderData) return
    if (!asked || (isInDoubt && isThere === false)) ask({ words: { [WORD]: first }, replace: true })
    else if (!isInDoubt || isThere) setShown({ question, asked })
  }, [ask, asked, first, isInDoubt, isThere, list.isPlaceholderData, question])

  return {
    person: asked ?? first,
    choose: (person: string) => ask({ words: { [WORD]: person } }),
  }
}
