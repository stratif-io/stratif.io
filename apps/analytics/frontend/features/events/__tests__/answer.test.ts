import { describe, expect, it } from 'vitest'
import type { Event } from '@/types'
import { answerOf, momentOf } from '../answer'

const NOW = new Date('2026-12-23T10:02')
const event = (change: Partial<Event> = {}): Event => ({
  user_id: 'prescott.pearl',
  event_name: 'Uploaded file',
  timestamp: '2026-12-13T23:55:51.571473',
  properties: {},
  ...change,
})

describe('the answer', () => {
  it('counts the events, and says which one came last', () => {
    expect(answerOf({ total: 308677, data: [event()] }, NOW)).toEqual({
      title: '308,677 events',
      detail: 'The last one: prescott.pearl did “Uploaded file” on Dec 13 at 23:55.',
    })
  })

  it('says the year when it is not this one', () => {
    const last = event({ timestamp: '2025-01-02T03:04:05' })
    expect(answerOf({ total: 2, data: [last] }, NOW).detail).toBe(
      'The last one: prescott.pearl did “Uploaded file” on Jan 2, 2025 at 03:04.'
    )
  })

  it('does not call the only one the last one', () => {
    expect(answerOf({ total: 1, data: [event()] }, NOW)).toEqual({
      title: '1 event',
      detail: 'The only one: prescott.pearl did “Uploaded file” on Dec 13 at 23:55.',
    })
  })

  it('knows that a page is seen, not done', () => {
    const last = event({ event_name: '/pricing' })
    expect(answerOf({ total: 2, data: [last] }, NOW).detail).toBe(
      'The last one: prescott.pearl saw /pricing on Dec 13 at 23:55.'
    )
  })

  it('does not need to know who it was', () => {
    const last = event({ user_id: null as unknown as string })
    expect(answerOf({ total: 2, data: [last] }, NOW).detail).toBe(
      'The last one: somebody did “Uploaded file” on Dec 13 at 23:55.'
    )
  })
})

describe('a moment', () => {
  it('has its seconds, and its year when it is not this one', () => {
    expect([
      momentOf('2026-12-13T23:55:51.571473', NOW),
      momentOf('2025-01-02 03:04:05', NOW),
    ]).toEqual(['Dec 13, 23:55:51', 'Jan 2, 2025, 03:04:05'])
  })

  it('is what the warehouse wrote, wherever this computer is', () => {
    expect([
      momentOf('2026-12-13T23:55:51+09:00', NOW),
      momentOf('2026-03-08T02:30:00', NOW), // that hour does not exist in New York
    ]).toEqual(['Dec 13, 23:55:51', 'Mar 8, 02:30:00'])
  })

  it('stays as it is when nobody can read it', () => {
    expect(momentOf('1765670151', NOW)).toBe('1765670151')
  })
})
