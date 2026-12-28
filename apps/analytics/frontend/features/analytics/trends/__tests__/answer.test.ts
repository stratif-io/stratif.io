import { describe, expect, it } from 'vitest'
import { bucketsBetween } from '@/lib/buckets'
import { periodOf } from '@/lib/period'
import type { Property } from '@/lib/conditions'
import { measuresOf } from '../measures'
import { trendOf, type TrendInput } from '../answer'

const NOW = new Date('2026-12-23T10:02')
const day = (text: string) => new Date(`2026-${text}T00:00`)
const EVENT: Property = { name: 'event_name', label: 'event', category: 'event' }
const PLAN: Property = { name: 'plan', label: 'plan', category: 'other' }
const [EVENTS, PEOPLE, AVERAGE, TOTAL, , , DIFFERENT] = measuresOf(
  [{ value: 'price', label: 'Price' }],
  [PLAN]
)

/** One row per week, from 14 September. */
const WEEKS = bucketsBetween('2026-09-14', '2026-12-28', 'week')
const weeks = (
  name: string | null,
  values: number[],
  split = 'event_name',
  column = 'count_events'
) => values.map((value, i) => ({ week: WEEKS[i], [split]: name, [column]: value }))
const plans = (byName: Record<string, number[]>, column = 'count_events') =>
  Object.entries(byName).flatMap(([name, values]) => weeks(name, values, 'plan', column))

const september = { from: day('09-14'), to: day('10-11') }
const autumn = { from: day('09-14'), to: day('12-06') } // twelve whole weeks
const trend = (input: Partial<TrendInput>) =>
  trendOf({
    measure: EVENTS,
    split: null,
    unit: 'week',
    period: periodOf(september, NOW),
    parts: weeks('', [250, 250, 250, 250]),
    before: 800,
    now: NOW,
    ...input,
  })
const byPlan = (byName: Record<string, number[]>, more: Partial<TrendInput> = {}) =>
  trend({ split: PLAN, parts: plans(byName), before: null, ...more })

describe('all together', () => {
  it('are counted, and compared with the period before', () => {
    expect(trend({}).title).toBe('1,000 events, 25% more than in the 4 weeks before')
  })

  it('are only counted when there is nothing before', () => {
    expect(trend({ before: null }).title).toBe('1,000 events')
  })

  it('can jump from one week to the next', () => {
    const { detail, mark } = trend({ parts: weeks('', [100, 100, 150, 140]) })
    expect([detail, mark]).toEqual([
      'There is a jump in the week of Sep 28: +50%.',
      { at: 2, text: '+50% in one week' },
    ])
  })

  it('do not say that a jump is the biggest: they climb more when they are back', () => {
    const parts = weeks('', [1000, 1000, 200, ...Array(2).fill(1000), ...Array(7).fill(1300)])
    const { detail } = trend({ period: periodOf(autumn, NOW), parts })
    expect(detail).toBe('There is a jump in the week of Oct 19: +30%.')
  })

  it('do not jump in a week that is not whole', () => {
    const period = periodOf({ from: day('09-17'), to: day('10-06') }, NOW)
    const { mark, open } = trend({ period, parts: weeks('', [10, 100, 101, 900]) })
    expect([mark, open]).toMatchObject([undefined, { first: true, last: true }])
  })

  it('says which weeks it only knows in part', () => {
    const between = (from: string, to: string) =>
      trend({ period: periodOf({ from: day(from), to: day(to) }, NOW) })
    expect(between('09-14', '10-11').partly).toEqual(['', '', '', ''])
    expect(between('09-17', '10-06').partly).toEqual(['in part', '', '', 'in part'])
    expect(between('12-07', '12-23').partly.slice(-3)).toEqual(['', '', 'so far'])
    expect(trend({ period: null }).partly[0]).toBe('')
  })

  it('do not jump from one day to the next: Mondays always do', () => {
    const parts = [
      { date: '2026-09-14', count_events: 10 },
      { date: '2026-09-15', count_events: 100 },
    ]
    expect(trend({ unit: 'day', parts }).mark).toBeUndefined()
  })

  it('are zero where the server says nothing', () => {
    const { all, labels } = trend({ parts: weeks('', [100, 100]) })
    expect([all, labels[3]]).toEqual([[100, 100, 0, 0], 'week of Oct 5'])
  })

  it('go back to the first one', () => {
    const { title, open } = trend({ period: null, before: null })
    expect([title, open]).toMatchObject(['1,000 events', { first: true, last: false }])
  })
})

const TEN = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`Plan ${i}`, [8]]))

describe('split by something', () => {
  it('say who has most of them, then how many there are', () => {
    const { title, detail } = byPlan(
      { Team: [150, 150, 150, 150], Free: [100, 100, 100, 100] },
      { before: 800 }
    )
    expect([title, detail]).toEqual([
      'Mostly Team: 60% of the events',
      '1,000 events, 25% more than in the 4 weeks before.',
    ])
  })

  it('have nothing to compare when there is only one', () => {
    const { title, detail } = byPlan({ Team: [250, 250, 250, 250] }, { before: 800 })
    expect([title, detail]).toEqual(['1,000 events, 25% more than in the 4 weeks before', ''])
  })

  it('say who comes first', () => {
    const { title } = byPlan({ Team: [46], Free: [30], Trial: [24] })
    expect(title).toBe('Team comes first, with 46% of the events')
  })

  it('say when the first two are as big as each other', () => {
    const { title } = byPlan({ Team: [41], Free: [39], Trial: [20] })
    expect(title).toBe('Team and Free are neck and neck: 41% and 39%')
  })

  it('do not call it a tie when a big one is several points ahead', () => {
    const { title } = trend({
      measure: PEOPLE,
      split: PLAN,
      parts: plans({ Team: [80], Free: [74] }, 'unique_users'),
      whole: weeks('', [100], 'nothing', 'unique_users'),
      total: 100,
    })
    expect(title).toBe('Team comes first, with 80% of the people')
  })

  it('say when there are too many for one to win', () => {
    const { title } = byPlan({ Team: [20], ...TEN })
    expect(title).toBe('No clear winner among 11 plans: Team comes first, with 20%')
  })

  it('do not mix up the events with their names', () => {
    const parts = [20, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8].flatMap((n, i) => weeks(`event_${i}`, [n]))
    expect(trend({ split: EVENT, parts }).title).toMatch(
      /^No clear winner among 11 different events:/
    )
  })

  it('have a winner among many, when it is big', () => {
    expect(byPlan({ Team: [60], ...TEN }).title).toBe('Team comes first, with 43% of the events')
  })

  it('have a winner among a few, even when it is small', () => {
    const { title } = byPlan({ Team: [29], Free: [25], Trial: [24], Paid: [22] })
    expect(title).toBe('Team comes first, with 29% of the events')
  })

  it('have the look of their value', () => {
    const split: Property = { name: 'country', label: 'country', category: 'geography' }
    const parts = [...weeks('FR', [2, 2], 'country'), ...weeks(null, [1, 1], 'country')]
    expect(trend({ split, parts }).series).toMatchObject([
      { name: 'France', icon: 'flags/fr' },
      { name: 'no country', icon: 'nothing' },
    ])
  })

  it('start a sentence with a capital, but never change a name', () => {
    const first = (split: Property, name: string) => {
      const parts = [name, 'b', 'c'].flatMap((one, i) => weeks(one, [46 - 10 * i], split.name))
      return trend({ split, parts }).title.split(' comes')[0]
    }
    expect([first(PLAN, 'free'), first(PLAN, 'free.fr'), first(EVENT, 'signup')]).toEqual([
      'Free',
      'free.fr',
      'signup',
    ])
  })

  it('call a country by its name', () => {
    const country: Property = { name: 'country', label: 'country', category: 'geography' }
    const title = (...others: number[]) =>
      trend({
        split: country,
        parts: [
          ...weeks('GB', [45], 'country'),
          ...others.flatMap((events, i) => weeks(['FR', 'DE', 'ES'][i], [events], 'country')),
        ],
      }).title
    expect([title(20, 20, 15), title(5)]).toEqual([
      'The United Kingdom comes first, with 45% of the events',
      'Mostly the United Kingdom: 90% of the events',
    ])
  })

  it('can have no value at all', () => {
    const parts = [...weeks('Team', [30], 'plan'), ...weeks(null, [70], 'plan')]
    expect(byPlan({}, { parts }).title).toBe('Mostly no plan: 70% of the events')
  })
})

describe('what stands out', () => {
  const FREE = [90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90]
  const long = (byName: Record<string, number[]>, more = {}) =>
    byPlan(byName, { period: periodOf(autumn, NOW), ...more })

  it('is the week where a value is far from its usual share', () => {
    const { mark, detail } = long({ Free: FREE, Team: [9, 9, 9, 9, 9, 95, 9, 9, 9, 9, 9, 9] })
    expect([mark, detail]).toEqual([
      { at: 5, name: 'Team', text: '95' },
      '1,274 events. Team stands out in the week of Oct 19: 95 events, against 9 in a usual week.',
    ])
  })

  it('can be a day', () => {
    const days = bucketsBetween('2026-09-14', '2026-09-20', 'day')
    const parts = [9, 9, 9, 95, 9, 9, 9].flatMap((team, i) => [
      { date: days[i], plan: 'Free', count_events: 90 },
      { date: days[i], plan: 'Team', count_events: team },
    ])
    const period = periodOf({ from: day('09-14'), to: day('09-20') }, NOW)
    expect(byPlan({}, { parts, unit: 'day', period }).detail).toBe(
      '779 events. Team stands out on Sep 17: 95 events, against 9 on a usual day.'
    )
  })

  it('is not a week where everything is big: the whole says it', () => {
    const big = (usual: number) => FREE.map((_, i) => (i === 5 ? 3 * usual : usual))
    expect(long({ Free: big(90), Team: big(30) }).mark).toEqual({
      at: 5,
      text: '+200% in one week',
    })
  })

  it('is not a value that grows and stays', () => {
    const { mark } = long({ Free: FREE, Team: [9, 9, 9, 9, 9, 9, 9, 95, 95, 95, 95, 95] })
    expect(mark?.name).toBeUndefined()
  })

  it('is not a value that does it now and then', () => {
    const { mark } = long({ Free: FREE, Team: [9, 9, 95, 9, 9, 9, 9, 90, 9, 9, 9, 9] })
    expect(mark?.name).toBeUndefined()
  })

  it('is not a big value that is somewhat bigger', () => {
    const { mark } = long({ Free: FREE.map((n, i) => (i === 5 ? 200 : n)), Team: FREE })
    expect(mark?.name).toBeUndefined()
  })

  it('is not something small next to the whole', () => {
    const { mark } = long({ Free: FREE, Team: [1, 1, 1, 1, 1, 6, 1, 1, 1, 1, 1, 1] })
    expect(mark).toBeUndefined()
  })

  it('is not a week that is not whole', () => {
    const period = periodOf({ from: day('09-14'), to: day('12-04') }, NOW)
    const team = [9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 95]
    expect(long({ Free: FREE, Team: team }, { period }).mark).toBeUndefined()
  })

  it('takes six whole weeks to know what is usual', () => {
    const { mark } = byPlan({ Free: [90, 90, 90, 90], Team: [9, 9, 60, 9] })
    expect(mark?.name).toBeUndefined()
  })
})

describe('what has moved', () => {
  const long = (team: number[]) =>
    byPlan(
      { Team: team, Free: team.map((n) => 100 - n) },
      { period: periodOf(autumn, NOW), before: null }
    ).detail

  it('is the value whose share changed the most between the first weeks and the last ones', () => {
    expect(long([60, 61, 62, 61, 65, 66, 67, 70, 80, 81, 80, 79])).toBe(
      '1,200 events. Team went from 61% of the events in the first 4 weeks to 80% in the last 4.'
    )
  })

  it('is not said when the weeks do not agree', () => {
    expect(long([40, 90, 45, 65, 65, 66, 67, 70, 50, 95, 90, 60])).toBe('1,200 events.')
  })

  it('is not said of a few points', () => {
    expect(long([60, 60, 61, 61, 62, 62, 63, 63, 64, 64, 65, 65])).toBe('1,200 events.')
  })
})

describe('people', () => {
  const people = (name: string, values: number[], split = 'event_name') =>
    weeks(name, values, split, 'unique_users')

  it('do several things: nobody adds them up', () => {
    const { title, detail, apart, series } = trend({
      measure: PEOPLE,
      split: EVENT,
      parts: [...people('Opened', [50, 60]), ...people('Completed', [40, 45])],
      whole: people('', [60, 72], 'nothing'),
      total: 100,
      totals: [
        { event_name: 'Opened', unique_users: 90 },
        { event_name: 'Completed', unique_users: 70 },
      ],
      before: 80,
    })
    expect([title, detail, apart]).toEqual([
      'Opened comes first, done by 90% of the people',
      '100 people, 25% more than in the 4 weeks before.', // 12 more in a week can be chance
      true,
    ])
    expect(series.map(({ name, total }) => [name, total])).toEqual([
      ['Opened', 90],
      ['Completed', 70],
    ])
  })

  it('are mostly in one country: then their parts add up', () => {
    const parts = plans({ Team: [60, 60], Free: [40, 40] }, 'unique_users')
    const input = { measure: PEOPLE, split: PLAN, parts, total: 150, totals: [] }
    const whole = (values: number[]) => ({ ...input, whole: people('', values, 'nothing') })
    expect([trend(whole([100, 100])).apart, trend(whole([80, 80])).apart]).toEqual([false, true])
  })
})

describe('different values', () => {
  it('have a size, and overlap', () => {
    const { title, apart, hasSizes } = trend({
      measure: DIFFERENT,
      split: EVENT,
      parts: [
        ...weeks('Opened', [4, 4], 'event_name', 'count_distinct_plan'),
        ...weeks('Completed', [2, 2], 'event_name', 'count_distinct_plan'),
      ],
      whole: weeks('', [5, 5], 'nothing', 'count_distinct_plan'),
      total: 5,
      totals: [
        { event_name: 'Opened', count_distinct_plan: 4 },
        { event_name: 'Completed', count_distinct_plan: 2 },
      ],
    })
    expect([title, apart, hasSizes]).toEqual([
      'Opened comes first, with 80% of the different plans',
      true,
      true,
    ])
  })
})

describe('a number', () => {
  it('has a level, higher or lower than before, and no size', () => {
    const { title, detail, hasSizes } = trend({
      measure: AVERAGE,
      split: EVENT,
      parts: [
        ...weeks('Paid', [40, 44.4], 'event_name', 'avg_price'),
        ...weeks('Refunded', [12, 12], 'event_name', 'avg_price'),
      ],
      whole: weeks('', [40, 44.4], 'nothing', 'avg_price'),
      total: 42.1,
      totals: [
        { event_name: 'Paid', avg_price: 42.1 },
        { event_name: 'Refunded', avg_price: 12 },
      ],
      before: 40,
    })
    expect([title, detail, hasSizes]).toEqual([
      'Average price: 42.1, 5% higher than in the 4 weeks before',
      'Paid is the highest, with 42.1.',
      false,
    ])
  })

  it('is not zero where there is nothing to average', () => {
    // A row without a price, and a week without a row.
    const paid = [40, null, 42].map((avg_price, i) => ({ week: WEEKS[i], avg_price }))
    const { all, series } = trend({ measure: AVERAGE, parts: paid, total: 41 })
    expect([all, series[0].values]).toEqual([
      [40, null, 42, null],
      [40, null, 42, null],
    ])
    const spent = trend({ measure: TOTAL, parts: weeks('', [300, 200], 'nothing', 'sum_price') })
    expect(spent.all).toEqual([300, 200, 0, 0])
  })

  it('has a size when it is a sum', () => {
    const { title, detail, hasSizes } = trend({
      measure: TOTAL,
      split: PLAN,
      parts: plans({ Team: [300, 300], Free: [200, 200] }, 'sum_price'),
      before: null,
    })
    expect([title, detail, hasSizes]).toEqual([
      'Mostly Team: 60% of the total price',
      'Total price: 1,000.',
      true,
    ])
  })

  it('has no size under zero', () => {
    const { title, detail, hasSizes } = trend({
      measure: TOTAL,
      split: PLAN,
      parts: plans({ Team: [300, 300], Free: [20, -40] }, 'sum_price'),
      before: null,
    })
    expect([title, detail, hasSizes]).toEqual([
      'Total price: 580',
      'Team is the highest, with 600.',
      false,
    ])
  })
})
