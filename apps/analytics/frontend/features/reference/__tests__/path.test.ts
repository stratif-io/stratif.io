import { describe, expect, it } from 'vitest'
import type { ApiRoute } from '@/types'
import { addressAt, pageOf, valuesIn } from '../path'

const route = {} as ApiRoute
const STORY = { method: 'GET', path: '/api/story', route }
const EVENTS = { method: 'GET', path: '/api/users/{user_id}/events', route }
const CONNECTIONS = { method: 'GET', path: '/api/connections/', route }
const CREATE = { method: 'POST', path: '/api/connections/', route }
const ALL = [STORY, EVENTS, CONNECTIONS, CREATE]

describe('the page of an address', () => {
  it('finds the address that it is about', () => {
    expect(addressAt('/reference/api/story', null, ALL)).toBe(STORY)
    expect(addressAt('/reference/api/connections', null, ALL)).toBe(CONNECTIONS)
    expect(addressAt('/reference/api/connections/', 'POST', ALL)).toBe(CREATE)
    expect(addressAt('/reference/api/users/%7Buser_id%7D/events', null, ALL)).toBe(EVENTS)
    expect(addressAt('/reference', null, ALL)).toBe(STORY)
  })

  it('knows who it is about, when it says so', () => {
    expect(valuesIn('/reference/api/users/a%40b/events', EVENTS)).toEqual({ user_id: 'a@b' })
    expect(valuesIn('/reference/api/users/%7Buser_id%7D/events', EVENTS)).toEqual({})
  })
})

describe('the page of a question that was asked', () => {
  const asked = (more: Record<string, string>) =>
    pageOf(
      `/api/path-funnel?${new URLSearchParams({ connection_id: 'one', events: 'a,b', ...more })}`
    )

  it('has the same words, conditions and people', () => {
    expect(asked({ filters: '{"country":"FR"}', people: '[1]' })).toEqual({
      path: '/reference/api/path-funnel',
      words: { events: 'a,b' },
      range: { from: null, to: null },
      filters: { country: 'FR' },
      people: '[1]',
    })
  })

  it('has the same days, and the same hours when it is about hours', () => {
    const days = asked({ start_date: '2026-12-01', end_date: '2026-12-23T10:02:00' })
    expect(days.range).toEqual({
      from: new Date('2026-12-01T00:00'),
      to: new Date('2026-12-23T00:00'),
    })
    const hours = asked({ start_date: '2026-12-01T08:00:00', end_date: '2026-12-01T09:59:59' })
    expect(hours.range).toEqual({
      from: new Date('2026-12-01T08:00:00'),
      to: new Date('2026-12-01T09:59:59'),
    })
  })
})
