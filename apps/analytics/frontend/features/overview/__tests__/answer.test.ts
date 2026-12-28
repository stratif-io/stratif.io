import { describe, expect, it } from 'vitest'
import { curveOf, overviewOf, sizeOf, stretchOf } from '../answer'
import { MEASURES } from '../measures'

const day = (text: string) => new Date(`${text}T00:00`)
const period = (from: string, to: string, days: number, open = false) => ({
  from: day(from),
  to: new Date(`${to}T23:59:59.999`),
  days,
  open,
})
const NOW = { people: 7520, events: 308_677, visits: 56_817, seconds: 287.4 }

const measure = (key: string) => MEASURES.find((one) => one.key === key)!

describe('overviewOf', () => {
  it('says how many people came, and what they did', () => {
    expect(overviewOf(NOW, 5059, 91)).toEqual({
      title: '7,520 people, 49% more than in the 13 weeks before',
      detail: '308,677 events in 56,817 visits of 4m 47s on average.',
    })
  })

  it('says it when there is nothing to compare with', () => {
    expect(overviewOf(NOW, null, 91)).toEqual({
      title: '7,520 people',
      detail:
        '308,677 events in 56,817 visits of 4m 47s on average. There is no earlier period to compare with.',
    })
  })

  it('compares nothing over all time', () => {
    expect(overviewOf(NOW, null, null).detail).toBe(
      '308,677 events in 56,817 visits of 4m 47s on average.'
    )
  })

  it('counts one of each, whose time is not known', () => {
    expect(overviewOf({ people: 1, events: 1, visits: 1, seconds: 0 }, null, null)).toEqual({
      title: '1 person',
      detail: '1 event in 1 visit.',
    })
  })

  it('gives the people first, and the rest once it is known', () => {
    expect(overviewOf({ people: 7520 }, 5059, 91)).toEqual({
      title: '7,520 people, 49% more than in the 13 weeks before',
      detail: undefined,
    })
  })
})

describe('the title of everything there is', () => {
  it('says how long it has been, once its days are known', () => {
    const told = { from: '2026-06-11', to: '2026-12-27' }
    expect(overviewOf(NOW, null, null, told).title).toBe(
      '7,520 people came in six and a half months'
    )
    expect(overviewOf(NOW, null, null).title).toBe('7,520 people')
  })
})

describe('stretchOf', () => {
  const months = ['2026-04-01', '2026-05-01', '2026-06-01', '2026-07-01']

  it.each([
    [months, '2026-05-01', '2026-06-30', [1, 2]],
    [months, '2026-07-01', '2026-07-12', [3, 3]],
    [months, '2026-04-22', '2026-04-22', [0, 0]],
    [months, '2026-01-01', '2026-02-28', undefined],
    [['2026-04-06', '2026-04-13', '2026-04-20'], '2026-04-01', '2026-04-30', [0, 2]],
    [['2026-04-06T22', '2026-04-06T23', '2026-04-07T00'], '2026-04-06', '2026-04-06', [0, 1]],
    [[], '2026-04-01', '2026-04-30', undefined],
  ])('finds the points of %j between %s and %s', (names, from, to, points) => {
    expect(stretchOf(names, { from, to })).toEqual(points)
  })
})

describe('sizeOf', () => {
  it.each([
    ['unique_users', 7520, 5059, '7,520', '+49%'],
    ['avg_session_duration_sec', 287.4, 280.78, '4m 47s', '+2%'],
    ['avg_events_per_session', 5.43, 5.43, '5.4', 'no change'],
    ['dau_mau_ratio', 0.1341, 0.1201, '13.4%', '+1.4 points'],
    ['retention_rate', 0.42, 0.4683, '42.0%', '−4.8 points'],
    ['dau_mau_ratio', 0.1582, 0.1579, '15.8%', 'no change'],
  ])('writes %s the way people read it', (key, now, before, value, change) => {
    expect(sizeOf(measure(key), now, before)).toEqual({ value, change })
  })

  it('says nothing of a change it does not know', () => {
    expect(sizeOf(measure('dau_mau_ratio'), 0.1341, null)).toEqual({ value: '13.4%', change: '' })
  })
})

describe('curveOf', () => {
  const rows = (...values: [string, number][]) => values.map(([date, value]) => ({ date, value }))

  const curve = (input: Partial<Parameters<typeof curveOf>[0]>) =>
    curveOf({
      measure: measure('unique_users'),
      rows: [],
      before: null,
      unit: 'day',
      period: null,
      today: new Date('2027-01-10T10:05'),
      ...input,
    })

  it('puts zero where nothing happened', () => {
    expect(
      curve({
        rows: rows(['2026-12-07', 5], ['2026-12-09 00:00:00', 7]),
        period: period('2026-12-07', '2026-12-10', 4),
      })
    ).toMatchObject({
      now: [5, 0, 7, 0],
      before: undefined,
      ticks: ['Dec 7', 'Dec 8', 'Dec 9', 'Dec 10'],
      open: { first: false, last: false },
    })
  })

  it('sets the period before under this one', () => {
    const { now, before } = curve({
      rows: rows(['2026-12-10', 1], ['2026-12-11', 2]),
      before: rows(['2026-12-08', 8]),
      period: period('2026-12-10', '2026-12-11', 2),
    })
    expect([now, before]).toEqual([
      [1, 2],
      [8, 0],
    ])
  })

  it('takes the week that looks most like it when the days do not match', () => {
    // From a Tuesday, 90 days touch 13 weeks. The 90 days before touch 14: a Monday is left out.
    const { now, before } = curve({
      before: rows(['2026-06-29', 4], ['2026-09-21', 5], ['2026-09-28', 1]),
      unit: 'week',
      period: period('2026-09-29', '2026-12-27', 90),
    })
    expect([now.length, before?.length, before?.at(0), before?.at(-1)]).toEqual([13, 13, 4, 5])
  })

  it('has no number for a week that the period before does not touch', () => {
    // From a Sunday, 90 days touch 14 weeks. The 90 days before touch 13.
    const { now, before } = curve({
      before: rows(['2026-07-06', 4]),
      unit: 'week',
      period: period('2026-10-04', '2027-01-01', 90),
    })
    expect([now.length, before?.slice(0, 3)]).toEqual([14, [null, 4, 0]])
  })

  it('knows when the last day is not over', () => {
    const today = new Date('2026-12-23T10:05')
    const days = { ...period('2026-12-20', '2026-12-23', 4), to: today, open: true }
    expect(curve({ period: days, today }).open).toEqual({ first: false, last: true, isNow: true })
  })

  it('only counts who left in weeks that are whole', () => {
    // From Wednesday the 9th to Monday the 28th, at ten: two weeks are whole.
    const today = new Date('2026-12-28T10:05')
    const weeks = ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']
    const { names, now, before, ticks, open } = curve({
      measure: measure('churned_users'),
      rows: rows([weeks[0], 40], [weeks[1], 41], [weeks[2], 42], [weeks[3], 900]),
      before: rows(['2026-11-23', 31], ['2026-11-30', 32]),
      unit: 'week',
      period: { ...period('2026-12-09', '2026-12-28', 20), to: today, open: true },
      today,
    })
    expect([names, now, before, ticks, open]).toEqual([
      weeks.slice(1, 3),
      [41, 42],
      [31, 32],
      ['Dec 14', 'Dec 21'],
      { first: false, last: false, isNow: false },
    ])
  })

  it('goes from the first event to the last one over all time', () => {
    const { ticks, now, open } = curve({
      rows: rows(['2026-08-01', 1], ['2026-10-01', 3]),
      unit: 'month',
    })
    expect([ticks, now, open]).toEqual([
      ['Aug', 'Sep', 'Oct'],
      [1, 0, 3],
      { first: true, last: false, isNow: false },
    ])
  })
})
