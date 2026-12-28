import { describe, expect, it } from 'vitest'
import type { Loyalty, LoyaltyGroup } from '@/types'
import { loyaltyOf, stitchesOf } from '../answer'

const DAYS = [1, 2, 7, 30, 100]
/** How many are here, away and gone, for each number of days. */
const groups = (...counts: [number, number, number][]): LoyaltyGroup[] =>
  DAYS.map((days, i) => {
    const [here, away, gone] = counts[i] ?? [0, 0, 0]
    return { days, here, away, gone }
  })
const loyalty = (about: Partial<Loyalty>): Loyalty => {
  const all = about.groups ?? []
  const people = all.reduce((sum, { here, away, gone }) => sum + here + away + gone, 0)
  return {
    first: '2026-09-01',
    last: '2026-11-29',
    window: 30,
    people,
    crowd: [['ada', [0, 50]]],
    groups: all,
    ...about,
  }
}

describe('who kept coming back', () => {
  const some = loyalty({ groups: groups([10, 200, 500], [5, 60, 20], [1, 4, 0]) })

  it('says how many did, and how many of these are still here', () => {
    expect(loyaltyOf(some)).toMatchObject({
      title: '11% of people came back on another day',
      detail: '90 of 800 people, and 70 of them came in the last 30 days.',
    })
  })

  it.each([
    [groups([1, 1, 1], [0, 0, 4]), '4 of 7 people, and none of them came in the last 30 days.'],
    [groups([1, 1, 1], [0, 0, 1]), '1 of 4 people, who did not come in the last 30 days.'],
    [groups([1, 1, 1], [1, 3, 0]), '4 of 7 people, and all of them came in the last 30 days.'],
    [groups([1, 1, 1], [1, 0, 0]), '1 of 4 people, who came in the last 30 days.'],
  ])('says it of a few of them', (groups, detail) => {
    expect(loyaltyOf(loyalty({ groups }))?.detail).toBe(detail)
  })

  it('says nothing of those who are gone when the period is too short', () => {
    const week = loyalty({ last: '2026-09-07', groups: groups([10, 20, 0], [1, 9, 0]) })
    expect(loyaltyOf(week)?.detail).toBe('10 of 40 people.')
  })

  it('says when nobody did', () => {
    expect(loyaltyOf(loyalty({ groups: groups([10, 20, 0]) }))).toMatchObject({
      title: 'Nobody came back on another day',
      detail: '30 people came, each of them on a single day.',
    })
  })

  it('needs more than a day', () => {
    const day = loyalty({ last: '2026-09-01', groups: groups([12, 0, 0]) })
    expect(loyaltyOf(day)).toMatchObject({
      title: '12 people came on this day',
      detail: 'Choose a longer period to see who comes back.',
    })
  })

  it('says why nobody can be followed for longer than a month', () => {
    const crowd: Loyalty['crowd'] = [
      ['ada', [0, 20]],
      ['bob', [60, 89]],
    ]
    const note = 'Some tools, like Umami, give everybody a new identity each month.'
    expect(loyaltyOf({ ...some, crowd })?.detail).toContain(note)
    expect(loyaltyOf(some)?.detail).not.toContain(note)
  })

  it('is nothing when nobody came', () => {
    expect(loyaltyOf(loyalty({ first: undefined, last: undefined }))).toBeNull()
  })
})

describe('the stages', () => {
  const names = (about: Partial<Loyalty>) =>
    loyaltyOf(loyalty(about))?.stages.map(({ name }) => name)

  it('go up to the first one that nobody has reached', () => {
    expect(names({ groups: groups([10, 0, 0]) })).toEqual(['1 day', '2 days or more'])
    expect(names({ groups: groups([10, 0, 0], [3, 0, 0], [0, 0, 1]) })).toEqual([
      '1 day',
      '2 to 6 days',
      '7 to 29 days',
      '30 days or more',
    ])
  })

  it('have a short name for a phone', () => {
    const { stages } = loyaltyOf(loyalty({ groups: groups([10, 0, 0], [3, 0, 0]) }))!
    expect(stages.map(({ short }) => short)).toEqual(['1 day', '2 to 6', '7+'])
  })

  it('stop at what the period allows', () => {
    const short = { last: '2026-09-10', groups: groups([10, 0, 0], [3, 0, 0], [1, 0, 0]) }
    expect(names(short)).toEqual(['1 day', '2 to 6 days', '7 days or more'])
    expect(names({ last: '2026-09-01', groups: groups([10, 0, 0]) })).toEqual(['1 day'])
  })
})

describe('the days', () => {
  it('have their year when there are several', () => {
    const all = groups([10, 0, 0])
    expect(loyaltyOf(loyalty({ groups: all }))?.days.at(-1)).toBe('Nov 29')
    expect(loyaltyOf(loyalty({ groups: all, first: '2025-12-31' }))?.days[0]).toBe('Dec 31, 2025')
  })
})

describe('the people of a stage, as a thread', () => {
  const { stages, dates } = loyaltyOf(
    loyalty({ groups: groups([10, 0, 9], [3, 0, 0], [2, 0, 0], [1, 0, 0]) })
  )!
  const sewn = (stage: number, isGone = false, day = dates.length - 1) =>
    stitchesOf({ stage, isGone, day }, stages, dates, 30)

  it('has the least and the most days that they came', () => {
    expect(sewn(0)).toEqual([{ returned: true, not: true }])
    expect(sewn(1)).toEqual([{ returned: true }, { days: 7, not: true }])
    expect(sewn(2)).toEqual([{ days: 7 }, { days: 30, not: true }])
    expect(sewn(3)).toEqual([{ days: 30 }])
  })

  it('does not say that they came less when nobody came more', () => {
    const few = loyaltyOf(loyalty({ groups: groups([10, 0, 0], [3, 0, 0]) }))!
    const day = few.dates.length - 1
    const [, second] = few.stages.map((_, stage) =>
      stitchesOf({ stage, isGone: false, day }, few.stages, few.dates, 30)
    )
    expect(second).toEqual([{ returned: true }])
  })

  it('has the days on which those who are gone did not come', () => {
    expect(sewn(0, true)).toEqual([
      { returned: true, not: true },
      { from: '2026-10-31', to: '2026-11-29', not: true },
    ])
    expect(sewn(0, true, 40).at(-1)).toEqual({ from: '2026-09-12', to: '2026-10-11', not: true })
  })
})
