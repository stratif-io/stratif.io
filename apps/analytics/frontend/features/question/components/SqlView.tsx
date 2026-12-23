import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, SqlViewer, copyText, type SqlWords } from '@stratif-io/design-system'
import { useAppStore } from '@/stores'

interface SqlViewProps {
  sql: string
  words?: SqlWords
  lit?: string | null
}

/** The query behind an answer, to read, to take away or to change. */
export function SqlView({ sql, words, lit }: SqlViewProps) {
  const navigate = useNavigate()
  const openInSql = useAppStore((state) => state.setPendingQueryStudioSql)
  const [copied, setCopied] = useState<string>()
  return (
    <div className="flex min-h-0 flex-col items-start gap-3">
      <SqlViewer query={sql} words={words} lit={lit} className="w-full" />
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
        <Button
          variant="ghost"
          onClick={() => void copyText(sql).then(() => setCopied(sql))}
          onBlur={() => setCopied(undefined)}
        >
          {copied === sql ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  )
}
