import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { firstAddress } from '../utils/firstAddress'

const about = (events: number, first: string, last: string) => ({
  events,
  people: 1,
  first: `${first}T09:00:00`,
  last: `${last}T09:00:00`,
  actions: [],
  kinds: 1,
})
const opened = (...known: Parameters<typeof about>) => {
  const address = new URL(firstAddress('one', about(...known)), 'http://localhost')
  expect(address.pathname).toBe('/dashboard')
  expect(address.searchParams.get('conn')).toBe('one')
  const [period, from, to, per] = ['period', 'from', 'to', 'per'].map((name) =>
    address.searchParams.get(name)
  )
  return [period ?? `${from} ${to}`, per]
}

describe('the first address of a database', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 27, 10) }))
  afterEach(() => vi.useRealTimers())

  it('shows the whole history', () => {
    expect(opened(6000, '2026-04-10', '2026-12-26')).toEqual(['all', 'month'])
    expect(opened(6000, '2026-11-10', '2026-12-26')).toEqual(['all', 'week'])
    expect(opened(6000, '2024-01-10', '2024-02-02')).toEqual(['all', 'day'])
  })

  it('shows as much of a large one as can be read quickly', () => {
    // 10,000 events a day: a year is 3.6 million.
    expect(opened(18_250_000, '2022-01-01', '2026-12-26')).toEqual([
      '2025-12-28 2026-12-27',
      'month',
    ])
    expect(opened(180_000_000, '2022-01-01', '2026-12-26')).toEqual([
      '2026-11-28 2026-12-27',
      'day',
    ])
  })

  it('goes where the events are', () => {
    expect(opened(180_000_000, '2020-01-01', '2024-12-26')).toEqual(['all', 'month'])
  })

  it('opens an empty one too', () => {
    const nothing = { ...about(0, '', ''), first: null, last: null }
    expect(firstAddress('one', nothing)).toContain('period=all')
  })
})
