import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { create } from 'zustand'
import { useScope } from '@/features/question/hooks/useScope'
import { executeQueryStudio } from '@/lib/api'
import { useAppStore } from '@/stores'
import type { QueryStudioResponse } from '@/types'
import { MOST, dedent, firstQuery, limited } from '../sql'

const LAST = 20 // queries

/** Where the query comes from: another page, a query that we propose, or an empty editor. */
export type Origin = 'question' | 'proposal' | 'nothing'

interface Draft {
  /** What is being written. Nothing until somebody writes. */
  sql: string | null
  origin: Origin
  /** The last queries, the latest first. */
  last: string[]
}

/** It waits here while other pages are open. */
export const useDraft = create<Draft>(() => ({ sql: null, origin: 'proposal', last: [] }))

const failed = (error: string): QueryStudioResponse => ({
  columns: [],
  rows: [],
  execution_time_ms: 0,
  error,
})

export function useQueryStudio() {
  const { connection, asked } = useScope()
  const sent = useAppStore((state) => state.pendingQueryStudioSql)
  const setSent = useAppStore((state) => state.setPendingQueryStudioSql)
  const { sql: written, origin, last } = useDraft()
  const [result, setResult] = useState<QueryStudioResponse>()
  const [isCut, setCut] = useState(false)

  // Another page sent its query here.
  useEffect(() => {
    if (sent === null) return
    useDraft.setState({ sql: dedent(sent), origin: 'question' })
    setSent(null)
  }, [sent, setSent])

  const sql = sent === null ? (written ?? firstQuery(asked)) : dedent(sent)
  const { mutate, isPending } = useMutation({
    mutationFn: ({ sql, isLimited }: { sql: string; isLimited: boolean }) =>
      executeQueryStudio(
        { sql: isLimited ? limited(sql) : sql, connection_id: connection ?? undefined },
        { meta: { cardName: 'SQL', querySnippet: sql.slice(0, 80) } }
      ),
    onMutate: ({ sql }) => {
      const others = last.filter((one) => one !== sql)
      useDraft.setState({ last: [sql, ...others].slice(0, LAST) })
    },
    onSuccess: (result, { isLimited }) => {
      setResult(result)
      setCut(isLimited && result.rows.length === MOST)
    },
    onError: (error) => setResult(failed(error.message)),
  })

  return {
    sql,
    origin: sent === null ? origin : 'question',
    write: (sql: string) => useDraft.setState(sql.trim() ? { sql } : { sql, origin: 'nothing' }),
    last,
    takeAgain: (sql: string) => useDraft.setState({ sql, origin: 'proposal' }),
    result,
    /** It has as many rows as we asked for: there can be more. */
    isCut,
    isRunning: isPending,
    run: (isLimited: boolean) => {
      if (sql.trim() && !isPending) mutate({ sql: sql.trim(), isLimited })
    },
  }
}
