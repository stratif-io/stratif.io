import { act, renderHook } from '@testing-library/react'
import { Fragment, StrictMode, type ReactNode } from 'react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/stores'
import { useUrlSync } from '@/hooks/useUrlSync'
import { pages } from '@/pages'
import { useAsk } from '../useAsk'
import { useScope } from '../useScope'
import type { Followed } from '@/lib/people'
import type { Stitch } from '@/types'

const day = (text: string) => new Date(`2026-${text}T00:00`)
const AUTUMN = 'from=2026-09-14&to=2026-12-13&per=week'

/** Everything that has to do with the address, on one page. */
function open(address: string, Mode: typeof StrictMode = Fragment) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Mode>
      <MemoryRouter initialEntries={[address]}>{children}</MemoryRouter>
    </Mode>
  )
  const { result } = renderHook(
    () => {
      const { pathname, search } = useLocation()
      return {
        settled: useUrlSync(),
        scope: useScope(),
        ask: useAsk(),
        navigate: useNavigate(),
        address: pathname + decodeURIComponent(search),
      }
    },
    { wrapper }
  )
  return result
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T10:02'), toFake: ['Date'] })
  useAppStore.setState(useAppStore.getInitialState(), true)
  useAppStore.setState({ activeConnectionId: 'one' })
  return () => vi.useRealTimers()
})

describe('useScope', () => {
  it('gives what the server needs, for the period and for the one before', () => {
    const { scope } = open(`/trends?conn=one&${AUTUMN}&f_country=France`).current
    const about = { connection_id: 'one', filters: { country: 'France' } }
    expect(scope.asked).toEqual({ ...about, start_date: '2026-09-14', end_date: '2026-12-13' })
    expect(scope.askedBefore).toEqual({
      ...about,
      start_date: '2026-06-15',
      end_date: '2026-09-13',
    })
  })

  it('has nothing before the first event', () => {
    expect(open('/trends?conn=one&period=all').current.scope.askedBefore).toBeNull()
  })

  describe('about people who were followed', () => {
    const thread: Stitch[] = [{ did: 'Paid' }]
    const page = { from: '2026-09-14', to: '2026-12-13' }
    const before = (...people: Followed[]) => {
      const who = encodeURIComponent(JSON.stringify(people))
      const { askedBefore } = open(`/trends?conn=one&${AUTUMN}&who=${who}`).current.scope
      return askedBefore && JSON.parse(askedBefore.people!)
    }

    it('takes those who did the same one period earlier', () => {
      expect(before({ ...page, thread })).toEqual([
        { from: '2026-06-15', to: '2026-09-13', thread },
      ])
    })

    it.each([
      ['long before', { from: '2026-01-01', to: '2026-03-31' }],
      ['at any time', {}],
    ])('keeps the same people when they were followed %s', (_, days) => {
      expect(before({ ...days, thread })).toEqual([{ ...days, thread }])
    })

    it.each<[string, Followed]>([
      ['some of its days', { from: '2026-12-01', to: '2026-12-13', thread }],
      ['the days before it', { from: '2026-06-15', to: '2026-09-13', thread }],
      ['a week of it', { ...page, thread: [{ from: '2026-12-07', to: '2026-12-13' }] }],
      [
        'a row that is a day',
        { ...page, thread: [{ analysis: 'lifecycle', count: 'New', row: '2026-12-07' }] },
      ],
    ])('compares with nothing when they were chosen for %s', (_, people) => {
      expect(before(people)).toBeNull()
    })
  })
})

describe('the address', () => {
  it('says the whole question as soon as the page opens', () => {
    useAppStore.getState().remember({
      range: { from: day('09-14'), to: day('12-13') },
      unit: 'week',
      filters: { country: 'France' },
      people: 'x',
    })
    expect(open('/trends?by=plan').current.address).toBe(
      `/trends?by=plan&conn=one&${AUTUMN}&f_country=France&who=x`
    )
  })

  it('is what the next page starts from', () => {
    open(`/trends?by=plan&conn=one&${AUTUMN}&f_country=France&who=x`)
    expect(useAppStore.getState()).toMatchObject({
      dateRange: { from: day('09-14'), to: day('12-13') },
      granularity: 'week',
      activeFilters: { country: 'France' },
      people: 'x',
      pageWords: { '/trends': 'by=plan' },
    })
  })

  it('is left alone on a page that asks nothing', () => {
    expect(open('/connections').current.address).toBe('/connections')
  })
})

describe('ask', () => {
  it('changes one word, and Back brings it back', () => {
    const page = open(`/trends?by=plan&conn=one&${AUTUMN}`)
    act(() => page.current.ask({ words: { by: 'country' } }))
    expect(page.current.address).toBe(`/trends?by=country&conn=one&${AUTUMN}`)
    act(() => page.current.navigate(-1))
    expect(page.current.address).toBe(`/trends?by=plan&conn=one&${AUTUMN}`)
  })

  it('takes away a word that says nothing', () => {
    const page = open(`/trends?by=plan&conn=one&${AUTUMN}`)
    act(() => page.current.ask({ words: { by: null } }))
    expect(page.current.address).toBe(`/trends?conn=one&${AUTUMN}`)
  })

  it('takes the scope to another page, with its own words', () => {
    const page = open(`/trends?by=plan&conn=one&${AUTUMN}&f_country=France`)
    act(() => page.current.ask({ path: '/paths', words: { start: 'Signed up' } }))
    expect(page.current.address).toBe(`/paths?start=Signed+up&conn=one&${AUTUMN}&f_country=France`)
  })

  it('changes the unit with the period', () => {
    const page = open(`/trends?conn=one&${AUTUMN}`)
    act(() => page.current.ask({ range: { from: day('12-07'), to: day('12-13') } }))
    expect(page.current.scope.unit).toBe('day')
  })
})

describe('another connection', () => {
  const asking = pages
    .map(({ path }) => path.replace(':id', 'habits'))
    .filter((path) => !/^\/(connections|query-log)/.test(path))

  it.each(asking)('in the menu: %s asks this one', (path) => {
    const page = open(`${path}?conn=one&${AUTUMN}`)
    act(() => useAppStore.getState().setActiveConnectionId('two'))
    expect(page.current.scope.connection).toBe('two')
  })

  it('in the address: the page waits until the store has it', () => {
    const page = open(`/trends?conn=two&${AUTUMN}&f_country=France`)
    expect(page.current.settled).toBe(true)
    expect(page.current.scope.connection).toBe('two')
    expect(useAppStore.getState()).toMatchObject({
      activeConnectionId: 'two',
      activeFilters: { country: 'France' },
    })
  })

  it('in the address: its words stay, even where React runs each effect twice', () => {
    const address = `/trends?by=plan&conn=two&${AUTUMN}&f_country=France&who=x`
    expect(open(address, StrictMode).current.address).toBe(address)
  })

  it('in the menu: the address follows, without the old words', () => {
    const page = open(`/trends?by=plan&conn=one&${AUTUMN}&f_country=France&who=x`)
    act(() => useAppStore.getState().setActiveConnectionId('two'))
    expect(page.current.address).toBe(`/trends?conn=two&${AUTUMN}`)
    act(() => page.current.navigate(-1))
    expect(page.current.address).toBe(`/trends?by=plan&conn=one&${AUTUMN}&f_country=France&who=x`)
    expect(useAppStore.getState().activeConnectionId).toBe('one')
  })
})
