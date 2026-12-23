import { describe, expect, it } from 'vitest'
import { periodOf } from '@/lib/period'
import type { Property } from '@/lib/conditions'
import { measuresOf } from '../measures'
import { trendOf, type TrendInput } from '../answer'

const NOW = new Date('2026-12-23T10:02')
const day = (text: string) => new Date(`2026-${text}T00:00`)
const EVENT: Property = { name: 'event_name', label: 'event', category: 'event' }
const PLAN: Property = { name: 'plan', label: 'plan', category: 'other' }
const [EVENTS, PEOPLE, AVERAGE] = measuresOf([{ value: 'price', label: 'Price' }], [])

/** One row per week: 14, 21 and 28 September, 5 October. */
const weeks = (
  name: string | null,
  values: number[],
  split = 'event_name',
  column = 'count_events'
) =>
  values.map((value, i) => ({
    week: ['2026-09-14', '2026-09-21', '2026-09-28', '2026-10-05'][i],
    [split]: name,
    [column]: value,
  }))

const september = { from: day('09-14'), to: day('10-11') }
const trend = (input: Partial<TrendInput>) =>
  trendOf({
    measure: EVENTS,
    split: EVENT,
    unit: 'week',
    period: periodOf(september, NOW),
    order: [],
    parts: [...weeks('Opened', [100, 100, 100, 100]), ...weeks('Completed', [150, 150, 150, 150])],
    before: { total: 800, totals: [] },
    now: NOW,
    ...input,
  })

describe('events', () => {
  it('are counted, and compared with the period before', () => {
    expect(trend({}).title).toBe('1,000 events, 25% more than in the 4 weeks before')
  })

  it('are only counted when there is nothing before', () => {
    expect(trend({ before: null }).title).toBe('1,000 events')
  })

  it('have a value that comes first', () => {
    expect(trend({}).detail).toBe('Completed makes 60% of them.')
  })

  it('can come from something else than an event', () => {
    const parts = [...weeks('Team', [30], 'plan'), ...weeks(null, [70], 'plan')]
    expect(trend({ split: PLAN, parts }).detail).toBe('No plan comes first, with 70%.')
  })

  it('can jump from one week to the next', () => {
    const { detail, mark } = trend({ parts: weeks('Opened', [100, 100, 150, 140]) })
    expect([detail, mark]).toEqual([
      'Opened makes 100% of them. The biggest jump is the week of Sep 28: +50%.',
      { at: 2, text: '+50% in one week' },
    ])
  })

  it('do not jump in a week that is not whole', () => {
    const period = periodOf({ from: day('09-17'), to: day('10-06') }, NOW)
    const { mark, open } = trend({ period, parts: weeks('Opened', [10, 100, 101, 900]) })
    expect([mark, open]).toMatchObject([undefined, { first: true, last: true }])
  })

  it('do not jump from one day to the next: Mondays always do', () => {
    const parts = [
      { date: '2026-09-14', count_events: 10, event_name: 'Opened' },
      { date: '2026-09-15', count_events: 100, event_name: 'Opened' },
    ]
    expect(trend({ unit: 'day', parts }).mark).toBeUndefined()
  })

  it('are zero where the server says nothing', () => {
    const { series, labels } = trend({ parts: weeks('Opened', [100, 100]) })
    expect([series[0].values, labels[3]]).toEqual([[100, 100, 0, 0], 'week of Oct 5'])
  })

  it('are drawn by seven values, and the others together', () => {
    const parts = [9, 8, 7, 6, 5, 4, 3, 2, 1].flatMap((n) => weeks(`Event ${n}`, [n]))
    const { figure } = trend({ parts, order: ['Event 9', 'Event 3'] })
    expect(figure.map(({ name, values }) => [name, values[0]])).toEqual([
      ['Event 9', 9],
      ['Event 3', 3],
      ['Event 8', 8],
      ['Event 7', 7],
      ['Event 6', 6],
      ['Event 5', 5],
      ['Event 4', 4],
      ['2 others', 3],
    ])
  })

  it('go back to the first one', () => {
    const { title, open } = trend({ period: null, before: null })
    expect([title, open]).toMatchObject(['1,000 events', { first: true, last: false }])
  })
})

describe('people', () => {
  const people = (name: string, values: number[], split = 'event_name') =>
    weeks(name, values, split, 'unique_users')

  it('do several things: each event is drawn apart', () => {
    const { title, detail, apart, series } = trend({
      measure: PEOPLE,
      parts: [...people('Opened', [50, 60]), ...people('Completed', [40, 45])],
      whole: people('', [60, 72], 'nothing'),
      total: 100,
      totals: [
        { event_name: 'Opened', unique_users: 90 },
        { event_name: 'Completed', unique_users: 70 },
      ],
      before: { total: 80, totals: [{ event_name: 'Opened', unique_users: 60 }] },
    })
    expect([title, detail, apart]).toEqual([
      '100 people, 25% more than in the 4 weeks before',
      'Opened was done by 90% of them. The biggest jump is the week of Sep 21: +20%.',
      true,
    ])
    expect(series.map(({ name, total, change }) => [name, total, change])).toEqual([
      ['Opened', 90, 0.5],
      ['Completed', 70, null],
    ])
  })

  it('are mostly in one country: then their layers add up', () => {
    const parts = [...people('Team', [60, 60], 'plan'), ...people('Free', [40, 40], 'plan')]
    const input = { measure: PEOPLE, split: PLAN, parts, total: 150, totals: [] }
    const whole = (values: number[]) => ({ ...input, whole: people('', values, 'nothing') })
    expect([trend(whole([100, 100])).apart, trend(whole([80, 80])).apart]).toEqual([false, true])
  })
})

describe('a number', () => {
  it('has a level, higher or lower than before', () => {
    const { title, detail, apart } = trend({
      measure: AVERAGE,
      parts: weeks('Paid', [40, 44.4], 'event_name', 'avg_price'),
      whole: weeks('', [40, 44.4], 'nothing', 'avg_price'),
      total: 42.1,
      totals: [{ event_name: 'Paid', avg_price: 42.1 }],
      before: { total: 40, totals: [] },
    })
    expect([title, detail, apart]).toEqual([
      'Average price: 42.1, 5% higher than in the 4 weeks before',
      'Paid is the highest, with 42.1. The biggest jump is the week of Sep 21: +11%.',
      true,
    ])
  })
})
