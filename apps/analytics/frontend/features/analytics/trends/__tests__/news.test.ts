import { describe, expect, it } from 'vitest'
import { sum } from '@/lib/numbers'
import { jumpOf, movedOf, outlierOf } from '../news'

/** The numbers of several values over the same units, all of them whole. */
const numbers = (byName: Record<string, number[]>) => {
  const rows = Object.values(byName)
  return {
    series: Object.entries(byName).map(([name, values]) => ({ name, values })),
    all: rows[0].map((_, i) => sum(rows.map((values) => values[i]))),
    whole: rows[0].map((_, i) => i),
    isCount: true,
  }
}
const FREE = [90, 90, 90, 90, 90, 90, 90, 90, 90]
/** The payments that fail each week. Something breaks on iOS in the eighth one. */
const FAILED = {
  iOS: [0, 1, 1, 0, 0, 1, 0, 9, 24, 18, 12, 14, 9],
  Windows: [1, 2, 1, 4, 0, 1, 2, 1, 2, 1, 0, 2, 1],
  Android: [0, 1, 0, 0, 1, 0, 0, 2, 2, 0, 1, 0, 1],
}

describe('jumpOf', () => {
  it('is the unit that gained the most on the one before', () => {
    expect(jumpOf(numbers({ All: [100, 100, 150, 300, 300] }))).toEqual({ at: 3, size: 1 })
  })

  it('is nothing when every unit is about the same', () => {
    expect(jumpOf(numbers({ All: [100, 101, 102, 101, 102] }))).toBeUndefined()
  })

  it('is not from one person to three', () => {
    expect(jumpOf(numbers({ All: [1, 3, 2, 4, 2] }))).toBeUndefined()
    expect(jumpOf(numbers({ All: [10, 30, 20, 40, 20] }))?.at).toBe(1)
  })

  it('is not a return to what it was before', () => {
    expect(jumpOf(numbers({ All: [100, 100, 80, 101, 100] }))).toBeUndefined()
    expect(jumpOf(numbers({ All: [100, 100, 60, 55, 115, 100] }))).toBeUndefined()
    // Here, most of it is new.
    expect(jumpOf(numbers({ All: [100, 100, 95, 180, 180] }))?.at).toBe(3)
  })

  it('can be small when it is not a number of things', () => {
    const level = (all: number[]) => jumpOf({ ...numbers({ All: all }), isCount: false })
    expect(level([1, 1, 3, 3])?.at).toBe(2)
    // But it is not one of the changes that such a number has all the time.
    expect(level([30, 33, 29, 31, 36, 32, 35, 30])).toBeUndefined()
    expect(level([30, 33, 29, 31, 48, 49, 46, 50])?.at).toBe(4)
    expect(level([40, 44])).toBeUndefined()
  })
})

describe('outlierOf', () => {
  it('says how much it was, and how much it usually is', () => {
    const news = outlierOf(numbers({ Free: FREE, Team: [9, 9, 9, 95, 9, 9, 9, 9, 9] }))
    expect(news).toMatchObject({ name: 'Team', at: 3, value: 95, usual: 9 })
  })

  it('takes the unit next to it for the same story', () => {
    const news = outlierOf(numbers({ Free: FREE, Team: [9, 9, 9, 95, 80, 9, 9, 9, 9] }))
    expect(news?.at).toBe(3)
  })

  it('is not a few events, that chance can bring', () => {
    expect(outlierOf(numbers(FAILED))).toBeUndefined()
  })

  it('is not one of the times when a value goes up and down', () => {
    const free = FREE.map((n) => 10 * n)
    const team = [90, 200, 40, 190, 60, 330, 50, 150, 90]
    expect(outlierOf(numbers({ Free: free, Team: team }))).toBeUndefined()
  })

  it('is the farthest of several', () => {
    const news = outlierOf(
      numbers({
        Free: FREE,
        Team: [9, 9, 60, 9, 9, 9, 9, 9, 9],
        Trial: [9, 9, 9, 9, 9, 95, 9, 9, 9],
      })
    )
    expect(news?.name).toBe('Trial')
  })
})

describe('movedOf', () => {
  it('goes from a share to another one', () => {
    const news = movedOf(
      numbers({
        Free: [60, 61, 60, 50, 50, 50, 30, 29, 30],
        Team: [10, 9, 10, 30, 30, 30, 50, 51, 50],
        Trial: [30, 30, 30, 20, 20, 20, 20, 20, 20],
      })
    )
    expect([news?.name, news?.from.toFixed(2), news?.to.toFixed(2)]).toEqual([
      'Team',
      '0.10',
      '0.50',
    ])
    expect(news?.units).toBe(3)
  })

  it('names the bigger of two that trade places by as much', () => {
    const team = [10, 11, 10, 20, 20, 20, 40, 41, 40]
    const free = [90, 89, 90, 80, 80, 80, 60, 59, 60]
    expect(movedOf(numbers({ Free: free, Team: team }))?.name).toBe('Free')
  })

  it('leaves out a unit where nothing happened', () => {
    const news = movedOf(
      numbers({
        Free: [90, 0, 89, 90, 80, 80, 80, 60, 59, 60],
        Team: [10, 0, 11, 10, 20, 20, 20, 40, 41, 40],
      })
    )
    expect(news?.name).toBe('Free')
  })

  it('is not a share of a few events', () => {
    const few = { Card: [1, 2, 1, 2, 2, 3, 2, 3, 3], Paypal: [2, 1, 1, 1, 0, 1, 0, 1, 0] }
    expect(movedOf(numbers(few))).toBeUndefined()
    expect(movedOf(numbers(FAILED))?.name).toBe('iOS')
  })

  it('takes three units at each end', () => {
    const news = movedOf(
      numbers({ Free: [90, 89, 90, 90, 60, 59], Team: [10, 11, 10, 10, 40, 41] })
    )
    expect(news).toBeUndefined()
  })
})
