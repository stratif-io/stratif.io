import { describe, expect, it } from 'vitest'
import { mean, median, sum } from '../numbers'

describe('a few numbers', () => {
  it('have a sum, a mean and a median', () => {
    const values = [1, 2, 9]
    expect([sum(values), mean(values), median(values)]).toEqual([12, 4, 2])
  })

  it('have a median between the two in the middle', () => {
    expect(median([10, 1, 3, 2])).toBe(2.5)
  })

  it('are nothing when there are none', () => {
    expect([sum([]), mean([])]).toEqual([0, 0])
  })
})
