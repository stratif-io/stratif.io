import { Thread } from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { title, writeThread } from '@/lib/thread'
import { Line } from './components/Line'
import { SeeThem } from './components/SeeThem'
import { ThreadTable } from './components/ThreadTable'
import { useLine } from './hooks/useLine'
import { useAbout, useThread } from './hooks/useThread'

/** From some people to a part of them, one click after the other. */
export function ThreadPage() {
  const { thread, follow } = useThread()
  const about = useAbout()
  const { people, above, line, query } = useLine(thread)
  const isStart = thread.length === 0
  const counts = isStart ? [people] : [above, people]

  return (
    <QuestionPage
      chart="thread"
      // A line that has no answer says why, under those that have one.
      query={isStart ? query : { ...query, error: null }}
      answer={{
        title: counts.every((one) => one !== null)
          ? title(thread, counts, about, line?.looks)
          : null,
        detail: isStart
          ? 'Each click keeps the people of a row, and goes on with them.'
          : undefined,
        next: isStart
          ? undefined
          : { label: 'Start again with everybody', onSelect: () => follow([]) },
      }}
      isEmpty={isStart && people === 0}
      views={['chart', 'table', 'sql']}
      table={<ThreadTable />}
      sql={line?.sql}
      actions={!isStart && people ? <SeeThem thread={thread} /> : undefined}
      sentence={
        <>
          Who came, and what did they do <Ending />
        </>
      }
    >
      <Thread>
        {[null, ...thread].map((_, length) => (
          <Line key={writeThread(thread.slice(0, length)) ?? ''} length={length} />
        ))}
      </Thread>
    </QuestionPage>
  )
}
