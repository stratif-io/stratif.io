import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/conditions'
import { everythingIn, traitsOf } from '../traits'

const KNOWN: Property[] = [
  { name: 'event_name', label: 'event', category: 'event' },
  { name: 'plan', label: 'plan', category: 'other' },
  { name: 'browser', label: 'browser', category: 'device' },
  { name: 'country', label: 'country', category: 'geography' },
  { name: 'Company size', label: 'company size', category: 'other', id: '7814-b36b' },
]
const EVENT = {
  plan: 'Business',
  browser: 'Chrome',
  country: 'US',
  city: '',
  '7814-b36b': 40,
  session_id: 's_fcc1',
  cart: { items: 2 },
}

describe('What an event says of somebody', () => {
  it('has the properties we know, one kind after the other', () => {
    expect(traitsOf(KNOWN, EVENT)).toEqual([
      { label: 'Country', value: 'United States', category: 'geography', icon: 'flags/us' },
      { label: 'Browser', value: 'Chrome', category: 'device', icon: 'logos/chrome' },
      { label: 'Plan', value: 'Business', category: 'other' },
      { label: 'Company size', value: '40', category: 'other' },
    ])
  })

  it('leaves out what it does not know', () => {
    expect(traitsOf(KNOWN, { plan: null, browser: undefined, country: '' })).toEqual([])
  })

  it('says no, and none', () => {
    const known = [
      { name: 'trial', label: 'trial', category: 'other' },
      { name: 'seats', label: 'seats', category: 'other' },
    ]
    expect(traitsOf(known, { trial: false, seats: 0 }).map(({ value }) => value)).toEqual([
      'false',
      '0',
    ])
  })

  it('ends with all the rest, under the names of the warehouse', () => {
    expect(everythingIn(KNOWN, EVENT).slice(4)).toEqual([
      { label: 'session_id', value: 's_fcc1', category: 'other' },
      { label: 'cart', value: '{"items":2}', category: 'other' },
    ])
  })
})
