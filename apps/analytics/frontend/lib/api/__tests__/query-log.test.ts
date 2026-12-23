import { afterEach, expect, it, vi } from 'vitest'
import { executeQueryStudio } from '@/lib/api'
import { useAppStore } from '@/stores'

afterEach(() => {
  vi.unstubAllGlobals()
  useAppStore.getState().clearQueryLog()
})

it.each([
  ['is answered', 200, { rows: [], error: null }, 'done'],
  ['is refused by the server', 500, { detail: 'Connection lost' }, 'failed'],
  ['is not understood by the warehouse', 200, { rows: [], error: 'Syntax error' }, 'failed'],
])('a query that %s is told so in the log', async (_, status, answer, inTheLog) => {
  vi.stubGlobal('fetch', async () => Response.json(answer, { status }))
  const asked = executeQueryStudio(
    { sql: 'SELECT 1' },
    { meta: { cardName: 'SQL', querySnippet: 'SELECT 1' } }
  )
  await asked.catch(() => {})
  expect(useAppStore.getState().queryLog.map((query) => query.status)).toEqual([inTheLog])
})
