import { useMemo } from 'react'
import { mainSql, useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope, type Asked } from '@/features/question/hooks/useScope'
import { EVENT, useEvents } from '@/features/question/hooks/useWarehouse'
import { fetchPathAnalysis, fetchPivot } from '@/lib/api'
import { withCondition } from '@/lib/conditions'
import { listOf, waysOf, type Counts } from '../answer'
import { SHORTEST, type PathsQuestion } from '../question'
import { treeOf } from '../tree'

const about = (querySnippet: string) => ({ meta: { cardName: 'Paths', querySnippet } })

/** How many times an event was done, and by how many people: a tree starts from there. */
async function countEvent(scope: Asked, event: string): Promise<Counts> {
  const { data } = await fetchPivot(
    {
      ...scope,
      row_dimensions: [EVENT.name],
      measures: ['count_events', 'unique_users'],
      filters: withCondition(scope.filters, EVENT, [event]),
    },
    about(`who did ${event}`)
  )
  const row = data.find((row) => row[EVENT.name] === event)
  return { events: Number(row?.count_events ?? 0), people: Number(row?.unique_users ?? 0) }
}

/** The ways that people take, and what they say. It asks nothing while both ends are open. */
export function usePaths(question: PathsQuestion) {
  const { asked } = useScope()
  const known = useEvents()
  const events = known.data
  const { start, end, least, most, pause, oneVisit, top } = question
  // To keep a single event would leave no way at all.
  const scope = { ...asked, filters: withCondition(asked.filters, EVENT, []) }

  const query = useAnswer(
    'paths',
    [question],
    async (scope) => {
      const [{ data, sql }, root] = await Promise.all([
        fetchPathAnalysis(
          {
            ...scope,
            start_event: start ?? undefined,
            end_event: end ?? undefined,
            min_path_length: least ?? SHORTEST,
            max_path_length: most,
            max_time_between_events: pause?.length,
            time_unit: pause?.unit,
            group_by: oneVisit ? 'session_id' : 'user_id',
            top_n: top,
          },
          about(`${start ?? 'anywhere'} → ${end ?? 'anywhere'}`)
        ),
        start && end ? null : countEvent(scope, (start ?? end)!),
      ])
      return { question, ways: waysOf(data), root, sql: mainSql(sql) }
    },
    start || end ? scope : null
  )

  const shown = query.data
  const answer = useMemo(() => {
    if (!shown || !events) return undefined
    const { question, ways, root } = shown
    return root
      ? { ways, tree: { ...treeOf(ways, question, root), isBefore: !question.start } }
      : { ways, list: listOf(ways, question, events) }
  }, [shown, events])
  return { query: known.error ? known : query, sql: shown?.sql, answer }
}
