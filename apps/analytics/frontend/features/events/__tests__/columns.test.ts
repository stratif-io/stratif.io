import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/conditions'
import type { Event } from '@/types'
import { cellOf, columnsOf, usualColumns } from '../columns'

const property = (name: string, category: string, filter?: number): Property => ({
  name,
  label: name,
  category,
  ...(filter !== undefined && { filter }),
})
const EVENT = property('event_name', 'event')
const PERSON = property('user_id', 'user')
const COUNTRY = property('country', 'geography', 0)
const CITY = property('city', 'geography')
const DEVICE = property('device_type', 'device', 1)
const BROWSER = property('browser', 'device')
const REFERRER = property('referrer', 'marketing')
const PLAN = property('plan', 'other')
const ALL = [EVENT, PERSON, COUNTRY, CITY, DEVICE, BROWSER, REFERRER, PLAN]

describe('the columns', () => {
  it('are the time, the event, the person, then the properties', () => {
    expect(columnsOf(ALL)).toEqual([
      'timestamp',
      'event_name',
      'user_id',
      'country',
      'city',
      'device_type',
      'browser',
      'referrer',
      'plan',
    ])
  })

  it('start with four properties: those with a filter, then one of each other kind', () => {
    expect(usualColumns(ALL)).toEqual([
      'timestamp',
      'event_name',
      'user_id',
      'country',
      'device_type',
      'referrer',
      'plan',
    ])
  })

  it('are completed with the first ones when there are not enough kinds', () => {
    expect(usualColumns([CITY, DEVICE, BROWSER]).slice(3)).toEqual([
      'city',
      'device_type',
      'browser',
    ])
  })
})

describe('a cell', () => {
  const event: Event = {
    user_id: 'zoe',
    event_name: 'Signed up',
    timestamp: '2026-12-13T23:55:51.571473',
    properties: { plan: 'Team', seats: 3, tags: ['a', 'b'], 'the-id': 'FR' },
  }

  it('says what the warehouse has', () => {
    const cells = ['timestamp', 'user_id', 'plan', 'seats', 'tags'].map((column) =>
      cellOf(event, column, ALL)
    )
    expect(cells).toEqual(['2026-12-13T23:55:51.571473', 'zoe', 'Team', 3, '["a","b"]'])
  })

  it('is empty when the event has no such property', () => {
    expect(cellOf(event, 'city', ALL)).toBe('')
  })

  it('finds a property by its id, as older connections name it', () => {
    expect(cellOf(event, 'country', [{ ...COUNTRY, id: 'the-id' }])).toBe('FR')
  })
})
