import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { fetchThread } from '@/lib/api'
import { countAfter, writeThread } from '@/lib/thread'
import type { Stitch } from '@/types'

interface Wanted {
  /** A property, to look only at it. */
  look?: string
  /** A day that the others do not come after. */
  until?: string
}

/** What the server says of the people at the end of a thread. No thread, no question. */
export function usePeople(thread: Stitch[] | null, { look, until }: Wanted = {}) {
  const scope = useScope()
  const asked = until ? { ...scope.asked, end_date: until } : scope.asked
  const of = thread && writeThread(thread)
  const query = useAnswer(
    'thread',
    [of, look],
    async (about) => {
      const line = await fetchThread(
        { ...about, thread: thread!, look },
        { meta: { cardName: 'Thread', querySnippet: look ?? `line ${thread!.length + 1}` } }
      )
      // The thread goes with its answer: the page may already be asking the next one.
      return { ...line, of }
    },
    thread ? asked : null
  )
  return { ...query, line: query.data?.of === of ? query.data : undefined, asked }
}

/** A line of a thread: its people, whose number the line above has often said already. */
export function useLine(thread: Stitch[], property?: string | null) {
  const above = usePeople(thread.length ? thread.slice(0, -1) : null)
  const own = usePeople(thread)
  // The first looks are there at once. Any other property is another question.
  const isAnother =
    property && own.line && !own.line.looks.some((look) => look.property === property)
  const more = usePeople(isAnother ? thread : null, { look: property ?? undefined })

  const stitch = thread.at(-1)
  const people =
    own.line?.people ?? (above.line && stitch && countAfter(above.line, stitch)) ?? null
  const looks = [...(own.line?.looks ?? []), ...((isAnother && more.line?.looks) || [])]
  return {
    people,
    /** How many people the line above has. */
    above: above.line?.people ?? null,
    line: own.line && { ...own.line, looks },
    query: isAnother ? more : own,
  }
}
