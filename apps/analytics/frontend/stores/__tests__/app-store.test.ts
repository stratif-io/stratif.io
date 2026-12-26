import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/stores'

const store = () => useAppStore.getState()
const start = useAppStore.getInitialState()
const day = (text: string) => new Date(`${text}T00:00`)
const AUTUMN = { from: day('2026-09-14'), to: day('2026-12-13') }
const SCOPE = { range: AUTUMN, unit: 'week', filters: {}, people: null } as const

/** The store as the browser finds it again, with what it had kept. */
async function reopened(state: object) {
  vi.resetModules()
  vi.mocked(window.localStorage.getItem).mockReturnValue(JSON.stringify({ state, version: 0 }))
  const { useAppStore: again } = await import('@/stores')
  vi.mocked(window.localStorage.getItem).mockReset()
  return again.getState()
}

beforeEach(() => {
  useAppStore.setState(start, true)
  vi.mocked(window.localStorage.setItem).mockClear()
})

it('starts with the last seven days, today included', () => {
  const { from, to } = start.dateRange
  expect(start.presetId).toBe('7d')
  expect(Math.round((to!.getTime() - from!.getTime()) / 86_400_000)).toBe(6)
})

describe('remember', () => {
  it('keeps the scope of the last question, and its preset when it has one', () => {
    store().remember({ ...SCOPE, filters: { country: 'France' }, people: '[{}]' })
    expect(store()).toMatchObject({
      dateRange: AUTUMN,
      presetId: null,
      granularity: 'week',
      activeFilters: { country: 'France' },
      people: '[{}]',
    })
  })

  it('keeps the words of each page', () => {
    store().remember(SCOPE, '/trends', 'by=plan')
    store().remember(SCOPE, '/funnel', 'events=A,B')
    expect(store().pageWords).toEqual({ '/trends': 'by=plan', '/funnel': 'events=A,B' })
  })

  it('tells nobody when nothing has changed', () => {
    const scope = { ...SCOPE, filters: { country: 'France' } }
    store().remember(scope, '/trends', 'by=plan')
    const before = store()
    store().remember({ ...scope, range: { ...AUTUMN } }, '/trends', 'by=plan')
    expect(store()).toBe(before)
  })
})

describe('another connection', () => {
  it('has other events and other properties: nothing of the question stays', () => {
    store().remember({ ...SCOPE, filters: { plan: 'Pro' }, people: '[{}]' }, '/funnel', 'events=A')
    store().setActiveConnectionId('two')
    expect(store()).toMatchObject({
      activeConnectionId: 'two',
      activeFilters: {},
      people: null,
      pageWords: {},
      dateRange: AUTUMN,
    })
  })
})

describe('when the app opens again', () => {
  const kept = { from: '2020-01-01T00:00:00.000Z', to: '2020-01-07T00:00:00.000Z' }

  it('counts the last seven days from today, not from the last visit', async () => {
    const { dateRange } = await reopened({ presetId: '7d', dateRange: kept })
    expect(dateRange).toEqual(start.dateRange)
  })

  it('keeps the days that were chosen one by one', async () => {
    const { dateRange } = await reopened({ presetId: null, dateRange: kept })
    expect(dateRange).toEqual({ from: new Date(kept.from), to: new Date(kept.to) })
  })
})

it('starts with a narrow sidebar on a phone', async () => {
  localStorage.clear()
  vi.resetModules()
  vi.stubGlobal('innerWidth', 390)
  const again = await import('@/stores')
  vi.unstubAllGlobals()
  expect(again.useAppStore.getState().sidebarOpen).toBe(false)
})

it('keeps the theme, but not the queries', () => {
  store().addQueryStart({ id: 'a', cardName: 'Trends', querySnippet: '' })
  store().setTheme('dark')
  const kept = vi.mocked(window.localStorage.setItem).mock.lastCall?.[1] ?? '{}'
  expect(Object.keys(JSON.parse(kept).state).sort()).toEqual([
    'activeConnectionId',
    'activeFilters',
    'dateRange',
    'granularity',
    'people',
    'presetId',
    'sidebarOpen',
    'theme',
  ])
})

describe('the query log', () => {
  const query = (id: string) => ({ id, cardName: 'Trends', querySnippet: 'events per week' })

  it('says when a query is over, and what it was', () => {
    store().addQueryStart(query('a'))
    store().setQuerySql('a', 'SELECT 1')
    store().markQueryFinish('a', 'done')
    expect(store().queryLog).toEqual([
      {
        ...query('a'),
        sql: 'SELECT 1',
        status: 'done',
        startedAt: expect.any(Number),
        finishedAt: expect.any(Number),
      },
    ])
  })

  it('shows the last one first', () => {
    store().addQueryStart(query('a'))
    store().addQueryStart(query('b'))
    expect(store().queryLog.map((entry) => entry.id)).toEqual(['b', 'a'])
  })

  it('can be emptied', () => {
    store().addQueryStart(query('a'))
    store().clearQueryLog()
    expect(store().queryLog).toEqual([])
  })
})
