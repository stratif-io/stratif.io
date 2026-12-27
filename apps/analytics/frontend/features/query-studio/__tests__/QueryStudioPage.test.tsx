import { EditorView } from '@codemirror/view'
import { act, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnalyticsProvider } from '@/lib/analytics'
import { useAppStore } from '@/stores'
import { openAt, type Answer } from '@/test/app'
import { useDraft } from '../hooks/useQueryStudio'
import { QueryStudioPage } from '../QueryStudioPage'

const RUN = '/api/query-studio/execute'
const rows = {
  columns: ['event_name', 'count_events'],
  rows: [['Signed up', 5148]],
  execution_time_ms: 12,
  error: null,
}
const track = vi.fn()
const open = (answers: Record<string, Answer> = {}) =>
  openAt(
    '/query-studio',
    <AnalyticsProvider adapter={{ track, page: vi.fn() }}>
      <QueryStudioPage />
    </AnalyticsProvider>,
    {
      '/api/connections/one/schema': { events_table: 'clicks', custom_properties: [] },
      '/api/connections/one/tables': {
        tables: [{ catalog: null, table_schema: 'main', name: 'clicks', full_name: 'main.clicks' }],
      },
      '/api/query-studio/events': {
        columns: [
          { name: 'user_id', sql: 'user_id' },
          { name: 'plan', sql: "properties->>'plan'" },
        ],
      },
      [RUN]: rows,
      ...answers,
    }
  )

const field = () => screen.getByRole('textbox', { name: 'SQL' })
const editor = () => EditorView.findFromDOM(field())!
const text = () => editor().state.doc.toString()
const write = (sql: string) =>
  act(() =>
    editor().dispatch({
      changes: { from: 0, to: editor().state.doc.length, insert: sql },
      selection: { anchor: sql.length },
    })
  )
const button = (name: string | RegExp) => screen.findByRole('button', { name })

beforeEach(() => useDraft.setState(useDraft.getInitialState(), true))
afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('SQL', () => {
  it('starts from a query that works, and runs it', async () => {
    const { user, sent } = open()
    expect(screen.getByRole('heading', { level: 1, name: 'Ask it yourself' })).toBeVisible()
    expect(screen.getByText('Start from this one. Change it, then run it.')).toBeVisible()
    await user.click(await button('Run'))
    expect(await screen.findByText('1 row in 12 ms')).toBeVisible()
    expect(sent(RUN)).toEqual([{ sql: `${text()}\nLIMIT 1000` }])
    expect(text()).toMatch(/^SELECT event_name,[^]*FROM events/)
  })

  it('runs with the keyboard, and adds no line to the query', async () => {
    const { user, sent } = open()
    write('SELECT 1')
    act(() => editor().focus())
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(await screen.findByText('1 row in 12 ms')).toBeVisible()
    expect([text(), sent(RUN)]).toEqual(['SELECT 1', [{ sql: 'SELECT 1\nLIMIT 1000' }]])
  })

  it('goes on with the query of a question, without the margin of the server', async () => {
    const page = open()
    act(() =>
      useAppStore.setState({ pendingQueryStudioSql: '\n    SELECT 1\n    FROM events\n  ' })
    )
    expect(text()).toBe('SELECT 1\nFROM events')
    expect(
      screen.getByText('This is the query of your last question. Change it, then run it.')
    ).toBeVisible()
    expect(useAppStore.getState().pendingQueryStudioSql).toBeNull()
    page.close()
  })

  it('forgets that question once the editor is empty', async () => {
    const { user } = open()
    act(() => useAppStore.setState({ pendingQueryStudioSql: 'SELECT 1' }))
    await user.click(await button('Clear'))
    write('SELECT 2')
    expect(screen.getByText('Write a query, then run it.')).toBeVisible()
  })

  it('has no limit when somebody says so', async () => {
    const { user, sent } = open()
    write('SELECT 1')
    await user.click(screen.getByRole('checkbox', { name: '1,000 rows at most' }))
    await user.click(await button('Run'))
    await screen.findByText('1 row in 12 ms')
    expect(sent(RUN)).toEqual([{ sql: 'SELECT 1' }])
  })

  it('says why there is no answer', async () => {
    const { user } = open({ [RUN]: { ...rows, error: 'no such column' } })
    await user.click(await button('Run'))
    expect(await screen.findByRole('alert')).toHaveTextContent('no such column')
  })

  it('says why too when the server itself fails', async () => {
    const { user } = open({ [RUN]: () => Promise.reject(new Error('Connection lost')) })
    await user.click(await button('Run'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Connection lost')
  })

  it('counts its visits', () => {
    open()
    expect(track.mock.calls).toEqual([['sql_studio_opened']])
  })
})

describe('the editor', () => {
  it('says that there can be more rows than the thousand that it asked for', async () => {
    const thousand = Array.from({ length: 1000 }, (_, i) => ['Signed up', i])
    const { user } = open({ [RUN]: { ...rows, rows: thousand } })
    await user.click(await button('Run'))
    expect(
      await screen.findByText('The first 1,000 rows, in 12 ms. There can be more.')
    ).toBeVisible()
    await user.click(screen.getByRole('checkbox'))
    await user.click(await button('Run'))
    expect(await screen.findByText('1,000 rows in 12 ms')).toBeVisible()
  })

  it('takes the names of the tables and of the columns where the cursor is', async () => {
    const { user } = open()
    write('SELECT  FROM events')
    act(() => editor().dispatch({ selection: { anchor: 7 } }))
    await user.click(await button('user_id'))
    await user.click(await button('plan'))
    expect(text()).toBe("SELECT user_id, properties->>'plan' FROM events")
  })

  it('writes a whole query when it is empty', async () => {
    const { user } = open()
    await user.click(await button('Clear'))
    expect([text(), await button('Run')]).toEqual(['', expect.objectContaining({ disabled: true })])
    await user.click(await button('clicks'))
    expect(text()).toBe('SELECT * FROM main.clicks LIMIT 100')
  })

  it('puts the query in order, with a button or with the keyboard', async () => {
    const { user } = open()
    write('select 1')
    await user.click(await button('Format'))
    await vi.waitFor(() => expect(text()).toBe('SELECT\n  1'))
    write('select 2')
    act(() => editor().focus())
    await user.keyboard('{Control>}{Shift>}f{/Shift}{/Control}')
    await vi.waitFor(() => expect(text()).toBe('SELECT\n  2'))
  })
})

describe('the last queries', () => {
  const run = async (user: ReturnType<typeof open>['user'], sql: string) => {
    write(sql)
    await user.click(await button('Run'))
    await vi.waitFor(async () => expect(await button('Run')).toBeEnabled())
  }

  it('can be taken again, each of them once', async () => {
    const { user } = open()
    expect(screen.queryByRole('button', { name: 'Last queries' })).not.toBeInTheDocument()
    await user.click(await button('Clear'))
    await run(user, 'SELECT 1')
    await run(user, 'SELECT 2')
    await run(user, 'SELECT 1')
    await user.click(await button('Last queries'))
    const items = screen.getAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual(['SELECT 1', 'SELECT 2'])
    await user.click(items[1])
    expect(text()).toBe('SELECT 2')
    expect(screen.getByText('Start from this one. Change it, then run it.')).toBeVisible()
  })

  it('are twenty at most', async () => {
    useDraft.setState({ last: Array.from({ length: 20 }, (_, i) => `SELECT ${i}`) })
    const { user } = open()
    await run(user, 'SELECT 20')
    const { last } = useDraft.getState()
    expect([last.length, last[0], last[19]]).toEqual([20, 'SELECT 20', 'SELECT 18'])
  })

  it('are still there after another page, like the one being written', async () => {
    const { user, close } = open()
    await run(user, 'SELECT 1')
    write('SELECT 1 + 1')
    close()
    open()
    expect(text()).toBe('SELECT 1 + 1')
    expect(await button('Last queries')).toBeVisible()
  })
})
