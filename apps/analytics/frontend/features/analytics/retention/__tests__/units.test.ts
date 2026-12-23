import { describe, expect, it } from 'vitest'
import { cohortUnit, cohortUnits } from '../units'

describe('cohortUnits', () => {
  it.each([
    [1, ['day']],
    [7, ['day']],
    [30, ['day', 'week']],
    [91, ['week', 'month']],
    [365, ['week', 'month', 'quarter']],
    [900, ['month', 'quarter', 'year']],
    [null, ['week', 'month', 'quarter', 'year']],
  ])('%s days: enough rows to compare, few enough to read', (days, units) => {
    expect(cohortUnits(days)).toEqual(units)
  })
})

describe('cohortUnit', () => {
  it('keeps the unit of the other pages when it can', () => {
    expect([cohortUnit('month', 91), cohortUnit('day', 91), cohortUnit('hour', 1)]).toEqual([
      'month',
      'week',
      'day',
    ])
  })
})
