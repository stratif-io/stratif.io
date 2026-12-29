import { useState } from 'react'
import { Computing } from '@stratif-io/design-system'
import { useAppStore } from '@/stores'

/** What the warehouse has answered since this question, and what it is computing. */
export function Progress() {
  const [since] = useState(Date.now)
  const left = useAppStore(({ runningQueries, queuedQueries }) => runningQueries + queuedQueries)
  const log = useAppStore((state) => state.queryLog)
  const isOver = ({ finishedAt = 0, status }: (typeof log)[number]) =>
    finishedAt >= since && status !== 'stopped'
  const answered = log.filter(isOver).length
  const running = log.filter(({ status }) => status === 'running')
  // What fills a menu is not a part of the page.
  const names = running.filter(({ auxiliary }) => !auxiliary).map(({ cardName }) => cardName)
  return (
    <Computing
      asked={answered + left}
      answered={answered}
      running={running.length}
      // The last one is the first of the log.
      names={[...new Set(names)].reverse()}
      since={since}
    />
  )
}
