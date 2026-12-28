import { describe, expect, it } from 'vitest'
import { categoryOf } from '../categories'

describe('categoryOf', () => {
  it('is what the name suggests, whatever its case', () => {
    expect(
      ['month', 'User_Name', 'device_type', 'country'].map((value) => categoryOf({ value }))
    ).toEqual(['time', 'user', 'device', 'geography'])
  })

  it('does not see "os" inside another word', () => {
    expect(['os', 'os_name', 'hostname', 'cost'].map((value) => categoryOf({ value }))).toEqual([
      'device',
      'device',
      'other',
      'other',
    ])
  })

  it('does not see a source in a resource', () => {
    expect(['source', 'utmSource', 'resource_type'].map((value) => categoryOf({ value }))).toEqual([
      'marketing',
      'marketing',
      'other',
    ])
  })

  it('is the one that was chosen, when there is one', () => {
    expect(categoryOf({ value: 'country', category: 'marketing' })).toBe('marketing')
  })

  it('is the last one when nothing tells, or when the choice is not known', () => {
    expect([{ value: 'plan_x' }, { value: 'country', category: 'gone' }].map(categoryOf)).toEqual([
      'other',
      'other',
    ])
  })
})
