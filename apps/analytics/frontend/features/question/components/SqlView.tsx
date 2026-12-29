import { useNavigate } from 'react-router-dom'
import { pageOf } from '@/features/reference/path'
import { Button, CopyButton, SqlViewer, type SqlWords } from '@stratif-io/design-system'
import { useAppStore } from '@/stores'
import { useAsk } from '../hooks/useAsk'
import { useScope } from '../hooks/useScope'

interface SqlViewProps {
  sql: string
  words?: SqlWords
  lit?: string | null
  /** What the server was asked. Without it, the last question that gave this SQL. */
  address?: string
}

/** The query behind an answer, to read, to take away or to change. */
export function SqlView({ sql, words, lit, address }: SqlViewProps) {
  const navigate = useNavigate()
  const ask = useAsk()
  const { people } = useScope()
  const openInSql = useAppStore((state) => state.setPendingQueryStudioSql)
  const found = useAppStore(
    ({ queryLog }) => queryLog.find((one) => [one.sql].flat().includes(sql))?.address
  )
  const asked = address ?? found
  const question = asked && pageOf(asked)
  return (
    <div className="flex min-h-0 flex-col items-start gap-3">
      <SqlViewer query={sql} words={words} lit={lit} className="w-full" />
      {(question ? question.people : people) && (
        <p className="text-sm text-muted-foreground">
          This query is about everybody: the people that you picked are not in it.
        </p>
      )}
      <div className="flex gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            openInSql(sql)
            navigate('/query-studio')
          }}
        >
          Open in SQL
        </Button>
        {question && (
          <Button variant="ghost" onClick={() => ask(question)}>
            From a program
          </Button>
        )}
        <CopyButton text={sql} />
      </div>
    </div>
  )
}
