import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/stores'
import type { QueryHistoryEntry } from '@/stores/app-store'
import { openAt } from '@/test/app'
import { QueryLogPage } from '../QueryLogPage'

const TEN = new Date(2026, 11, 23, 10, 0, 0).getTime()

/** A query that took 412 ms. */
const query = (id: string, change: Partial<QueryHistoryEntry> = {}): QueryHistoryEntry => ({
  id,
  cardName: 'Trends',
  querySnippet: `about ${id}`,
  startedAt: TEN,
  finishedAt: TEN + 412,
  status: 'done',
  sql: `SELECT ${id}`,
  ...change,
})
const running = { status: 'running', finishedAt: undefined, sql: undefined } as const

function open(queryLog: QueryHistoryEntry[], queuedQueries = 0) {
  const page = openAt('/query-log', <QueryLogPage />)
  act(() => useAppStore.setState({ queryLog, queuedQueries }))
  return page
}
const title = () => screen.getByRole('heading', { level: 1 }).textContent
const lines = () => screen.queryAllByRole('listitem').map((line) => line.textContent)

afterEach(() => vi.useRealTimers())

describe('the queries of the session', () => {
  it('are counted, and went well', () => {
    open([query('a'), query('b')])
    expect(title()).toBe('2 queries this session')
    expect(screen.getByText('All of them answered.')).toBeVisible()
  })

  it('may be on their way, or have failed', () => {
    open([query('a', running), query('b', { status: 'failed' }), query('c')], 3)
    expect(screen.getByText('1 running, 3 waiting, 1 failed.')).toBeVisible()
  })

  it('may have been stopped, which is not a failure', () => {
    open([query('a', { status: 'stopped' }), query('b')])
    expect(screen.getByText('1 stopped.')).toBeVisible()
    expect(lines()[0]).toBe('Trendsabout astopped after 412 ms10:00:00')
  })

  it('have a line each: what for, how long and when', () => {
    open([
      query('b', {
        startedAt: TEN + 65_000,
        finishedAt: TEN + 67_380,
        sql: ['SELECT 1', 'SELECT 2'],
      }),
      query('a', { status: 'failed' }),
    ])
    expect(lines()).toEqual([
      'Trendsabout b, 2 queries2.4 s10:01:05',
      'Trendsabout afailed after 412 ms10:00:00',
    ])
  })

  it('show how long they have been running', () => {
    openAt('/query-log', <QueryLogPage />)
    vi.useFakeTimers({ now: TEN + 1000, toFake: ['Date', 'setInterval', 'clearInterval'] })
    act(() => useAppStore.setState({ queryLog: [query('a', running)] }))
    expect(lines()).toEqual(['Trendsabout a1.0 s10:00:00'])
    act(() => vi.advanceTimersByTime(600))
    expect(lines()).toEqual(['Trendsabout a1.6 s10:00:00'])
  })

  it('are none at first', () => {
    open([])
    expect(title()).toBe('No query yet')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('one query', () => {
  it('shows its SQL, in as many parts as it has', async () => {
    const { user } = open([query('a', { sql: ['SELECT 1', 'SELECT 2'] })])
    const line = screen.getByRole('button', { name: /about a/ })
    await user.click(line)
    const parts = [...document.querySelectorAll('pre')]
    expect(parts.map((part) => part.textContent?.replace(/\s+/g, ' '))).toEqual([
      'SELECT 1',
      'SELECT 2',
    ])
    await user.click(line)
    expect(document.querySelector('pre')).not.toBeInTheDocument()
  })

  it('goes on in the SQL page', async () => {
    const { user, path } = open([query('a', { sql: ['SELECT 1', 'SELECT 2'] })])
    await user.click(screen.getByRole('button', { name: /about a/ }))
    await user.click(screen.getAllByRole('button', { name: 'Open in SQL' })[1])
    expect([path(), useAppStore.getState().pendingQueryStudioSql]).toEqual([
      '/query-studio',
      'SELECT 2',
    ])
  })

  it('goes to its own question from a program, not to another one with the same SQL', async () => {
    const [visits, length] = ['total_sessions', 'avg_session_duration_sec'].map((metric) =>
      query(metric, { sql: 'SELECT 1', address: `/api/mission-control/metric?metric=${metric}` })
    )
    const { user, path, words } = open([visits, length])
    await user.click(screen.getByRole('button', { name: /about avg_session/ }))
    await user.click(screen.getByRole('button', { name: 'From a program' }))
    expect(path()).toBe('/reference/api/mission-control/metric')
    expect(words().metric).toBe('avg_session_duration_sec')
  })

  it('says when some people were picked: its SQL does not', async () => {
    const people = JSON.stringify([[{ did: 'Signed up' }]])
    const address = `/api/pivot?${new URLSearchParams({ people })}`
    const { user } = open([query('a', { address }), query('b', { address: '/api/pivot' })])
    await user.click(screen.getByRole('button', { name: /about b/ }))
    expect(screen.queryByText(/people that you picked/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /about a/ }))
    expect(screen.getByText(/people that you picked/)).toBeVisible()
  })

  it('has nothing to show when its SQL is not known', () => {
    open([query('a', { sql: undefined })])
    expect(within(screen.getByRole('listitem')).queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('some of the queries', () => {
  it('can be those that failed', async () => {
    const { user } = open([query('a', { status: 'failed' }), query('b')])
    const ways = screen.getAllByRole('radio').map((way) => way.textContent)
    expect(ways).toEqual(['All 2', 'Running 0', 'Answered 1', 'Failed 1'])
    await user.click(screen.getByRole('radio', { name: 'Failed 1' }))
    expect(lines()).toEqual(['Trendsabout afailed after 412 ms10:00:00'])
    await user.click(screen.getByRole('radio', { name: 'Running 0' }))
    expect(screen.getByText('None of them.')).toBeVisible()
  })

  it('stay aside: those that fill the menus', async () => {
    const { user } = open([query('a'), query('b', { auxiliary: true, status: 'failed' })])
    expect([title(), lines().length]).toEqual(['1 query this session', 1])
    expect(screen.getByText('It answered.')).toBeVisible()
    await user.click(screen.getByRole('checkbox', { name: 'Show the one that fills the menus' }))
    expect([title(), lines().length]).toEqual(['2 queries this session', 2])
    expect(screen.getByText('1 failed.')).toBeVisible()
  })

  it('may be only those: there is nothing else to choose', async () => {
    const { user } = open([query('a', { auxiliary: true }), query('b', { auxiliary: true })])
    expect(title()).toBe('No query yet')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Show the 2 that fill the menus' }))
    expect(title()).toBe('2 queries this session')
  })

  it('are all forgotten, on demand', async () => {
    const { user } = open([query('a')])
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(title()).toBe('No query yet')
  })
})
