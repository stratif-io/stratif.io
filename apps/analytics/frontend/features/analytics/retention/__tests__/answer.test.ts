import { addWeeks, format } from 'date-fns'
import { describe, expect, it } from 'vitest'
import { retentionOf } from '../answer'

/** What the server says about the autumn of the sample warehouse, the latest week first. */
const AUTUMN = [
  ['2026-12-07', 405, []],
  ['2026-11-30', 413, [62.7]],
  ['2026-11-23', 386, [71.5, 63.0]],
  ['2026-11-16', 358, [66.8, 60.1, 53.1]],
  ['2026-11-09', 397, [66.2, 53.7, 48.4, 46.1]],
  ['2026-11-02', 399, [65.9, 58.6, 51.4, 43.6, 42.9]],
  ['2026-10-26', 386, [59.3, 47.7, 36.3, 29.5, 29.8, 25.4]],
  ['2026-10-19', 713, [59.6, 45.4, 37.4, 32.3, 25.4, 22.9, 20.8]],
  ['2026-10-12', 327, [58.7, 49.8, 41.9, 36.1, 28.1, 25.4, 24.8, 22.9]],
  ['2026-10-05', 333, [56.2, 48.0, 38.1, 29.1, 26.1, 22.2, 20.4, 17.4, 17.4]],
] as const

const cohort = (date: string, size: number, back: readonly (number | null)[], units = 12) => ({
  cohort_date: date,
  cohort_size: size,
  people_series: [
    size,
    ...back.map((share) => share && Math.round((share * size) / 100)),
    ...Array<null>(units - back.length).fill(null),
  ],
})
const autumn = AUTUMN.map(([date, size, back]) => cohort(date, size, back))
/** The same people every week. */
const weeks = (count: number, back: number[]) =>
  Array.from({ length: count }, (_, k) =>
    cohort(`2026-11-${String(2 + 7 * k).padStart(2, '0')}`, 100, back)
  ).reverse()

describe('retentionOf', () => {
  it('finds since when people come back more', () => {
    expect(retentionOf(autumn, 'week')).toMatchObject({
      title: 'People who arrived since Nov 2 come back more',
      detail:
        'Four weeks later, 45% of them are here again, against 32% of those who arrived before.',
      since: '2026-11-02',
      turn: 4,
    })
  })

  it('says it when they come back less', () => {
    const less = autumn.map((row, i) => ({ ...autumn[autumn.length - 1 - i], ...dates(row) }))
    expect(retentionOf(less, 'week').title).toMatch(/^People who arrived since .* come back less$/)
  })

  it('finds when many others came, after a few people who come back', () => {
    // A website opens in the week of Apr 27. What the last weeks before it say is chance.
    const few = [6, 5, 7, 6, 5, 4, 5, 4].map((back) => [12, back, 2, 2, 2])
    const many = [36, 33, 37, 35, 36, 34, 35, 36].map((back) => [300, back, 3, 3, 3])
    const rows = [...few, ...many].map(([size, ...back], k) => ({
      cohort_date: format(addWeeks(new Date(2026, 2, 2), k), 'yyyy-MM-dd'),
      cohort_size: size,
      people_series: [size, ...back],
    }))
    expect(retentionOf(rows.reverse(), 'week').since).toBe('2026-04-27')
  })

  describe('when a few rows are not like the others', () => {
    /** How many arrived each month from May on, and the share of them who came back. */
    const months = (...rows: [number, number[]][]) =>
      retentionOf(
        rows.map(([size, back], k) => cohort(`2026-0${5 + k}-01`, size, back)).reverse(),
        'month'
      )
    const usual: [number, number[]][] = [
      [700, [31, 22, 20, 18]],
      [750, [32, 23, 20, 19]],
      [800, [33, 24, 22, 20]],
    ]

    it('names the month that is alone', () => {
      // A campaign brings many people in August, who do not stay. September is like July.
      const campaign = months(...usual, [3000, [12, 9]], [900, [32]], [900, []])
      expect(campaign).toMatchObject({
        title: 'People who arrived in August came back less',
        detail: 'Two months later, 9% of them were here again, against 23% of the others.',
        heading: 'These people, and the others',
        turn: 3,
        since: undefined,
        alone: '2026-08-01',
        sets: [
          { name: 'the others', kind: 'before' },
          { name: 'Aug', kind: 'since', shares: [0.12, 0.09] },
        ],
      })
    })

    it('says from when to when, once it is over', () => {
      const twice = months(...usual, [900, [12, 9]], [900, [13, 9]], [900, [31]], [900, [32]])
      expect(twice).toMatchObject({
        title: 'People who arrived between August and September came back less',
        turn: 3,
        since: '2026-08-01',
        alone: undefined,
        sets: [{ name: 'the others' }, { name: 'Aug to Sep' }],
      })
    })

    it('names two weeks', () => {
      const rows = [60, 61, 59, 20, 21, 60, 61].map((share, k) =>
        cohort(format(addWeeks(new Date(2026, 9, 5), k), 'yyyy-MM-dd'), 300, [share, share])
      )
      expect(retentionOf(rows.reverse(), 'week').title).toBe(
        'People who arrived between the weeks of Oct 26 and Nov 2 came back less'
      )
    })

    it('does not speak of those who had no time to come back yet', () => {
      const last = months(...usual, [900, [12]], [900, []], [900, []])
      expect(last).toMatchObject({
        title: 'People who arrived in August came back less',
        detail: 'A month later, 12% of them were here again, against 32% of the others.',
        alone: '2026-08-01',
      })
    })

    it('says how long the difference lasts', () => {
      const first = months([400, [78, 24, 21, 19]], ...usual)
      expect(first).toMatchObject({
        title: 'People who arrived in May came back more',
        detail: 'A month later, 78% of them were here again, against 32% of the others.',
      })
    })

    it('goes on until somebody shows that it is over', () => {
      const few = months(...usual, [900, [12, 9]], [900, [13, 9]], [9, [22]])
      expect(few.title).toBe('People who arrived since August come back less')
    })
  })

  it('does not count on a few people', () => {
    // Two people of ten came back, once.
    const back = [1, 1, 0, 2, 1, 20, 0, 1, 2].map((share, k) =>
      cohort(`2026-12-${String(1 + k).padStart(2, '0')}`, share === 20 ? 10 : 100, [share, share])
    )
    expect(retentionOf(back.reverse(), 'day').turn).toBe(-1)
  })

  it('gives each row its people, the first ones to arrive on top', () => {
    const { rows } = retentionOf(autumn, 'week')
    expect([rows[0], rows[9]]).toEqual([
      {
        label: 'Oct 5',
        size: 333,
        shares: [187, 160, 127, 97, 87, 74, 68, 58, 58].map((back) => back / 333),
      },
      { label: 'Dec 7', size: 405, shares: Array(9).fill(null) },
    ])
  })

  it('draws the people of before, and those since', () => {
    const { sets } = retentionOf(autumn, 'week')
    expect(sets.map(({ name, kind, shares }) => [name, kind, shares.length])).toEqual([
      ['before', 'before', 8],
      ['since Nov 2', 'since', 4],
    ])
  })

  it('starts with the first of them when they come back less and less', () => {
    const arrived: [number, number[]][] = [
      ...Array.from({ length: 6 }, (): [number, number[]] => [600, [36, 28, 25, 24]]),
      [900, [28, 21, 19, 18]],
      [1000, [26, 20, 17]],
      // This is where the two halves differ most.
      [1500, [23, 18]],
      [1600, [23]],
      [1700, []],
    ]
    const rows = arrived.map(([size, back], k) =>
      cohort(format(new Date(2026, k, 1), 'yyyy-MM-dd'), size, back)
    )
    const { title, since, turn } = retentionOf(rows.reverse(), 'month')
    expect([title, since, turn]).toEqual([
      'People who arrived since July come back less',
      '2026-07-01',
      6,
    ])
  })

  it('writes a month in short on the curve', () => {
    const shares = [60, 58, 61, 59, 20, 21, 19, 20]
    const rows = shares.map((share, k) =>
      cohort(format(new Date(2025, 9 + k, 1), 'yyyy-MM-dd'), 200, Array(4).fill(share))
    )
    const { title, sets } = retentionOf(rows.reverse(), 'month')
    expect([title, sets[1].name]).toEqual([
      'People who arrived since February 2026 come back less',
      'since Feb 2026',
    ])
  })

  it('counts everybody together when nothing changes', () => {
    expect(retentionOf(weeks(4, [60, 45, 35, 30]), 'week')).toMatchObject({
      title: '60% of people come back the week after they arrive',
      detail: 'Four weeks later, 30% of them are here again.',
      since: undefined,
      turn: -1,
      sets: [{ name: 'all of them', kind: 'since', shares: [0.6, 0.45, 0.35, 0.3] }],
    })
  })

  it('does not take chance for a change', () => {
    // Two people of eleven came back, after days when one or nobody did.
    const days = [
      cohort('2026-12-24', 12, []),
      cohort('2026-12-23', 7, [0]),
      cohort('2026-12-22', 11, [18.2, 9.1]),
      cohort('2026-12-21', 4, [0, 0, 0]),
      cohort('2026-12-20', 3, [0, 0, 0, 0]),
      cohort('2026-12-19', 3, [33.3, 0, 0, 0]),
      cohort('2026-12-18', 5, [0, 0, 0, 0]),
      cohort('2026-12-17', 4, [0, 0, 0, 0]),
    ]
    expect(retentionOf(days, 'day')).toMatchObject({
      title: '8% of people come back the day after they arrive',
      turn: -1,
    })
  })

  it('stops at the last week that somebody has lived', () => {
    expect(retentionOf(weeks(3, [60, 45]), 'week')).toMatchObject({
      detail: 'Two weeks later, 45% of them are here again.',
      rows: [{ shares: [0.6, 0.45] }, {}, {}],
    })
  })

  it('does not guess before a whole week has passed', () => {
    expect(retentionOf([cohort('2026-12-07', 40, [])], 'week')).toMatchObject({
      title: 'It is too early to tell',
      detail: 'The week after they arrived is not over yet.',
      example: undefined,
    })
  })

  it('is about these people, whoever they are', () => {
    expect(retentionOf(weeks(4, [60, 45, 35, 30]), 'week').heading).toBe('Week after week')
  })

  it('says that nobody comes back, and that a tool can be the reason', () => {
    const months = ['2026-10-01', '2026-11-01', '2026-12-01']
    const lost = months.map((month, k) => cohort(month, 100, Array(2 - k).fill(0))).reverse()
    expect(retentionOf(lost, 'month')).toMatchObject({
      title: 'Nobody comes back the month after they arrive',
      detail: 'Some tools, like Umami, give everybody a new identity each month.',
      isNobody: true,
    })
    expect(retentionOf(weeks(3, [0, 0]), 'week')).toMatchObject({
      title: 'Nobody comes back the week after they arrive',
      detail: undefined,
      isNobody: true,
    })
    expect(retentionOf(weeks(3, [0, 5]), 'week')).toMatchObject({
      title: '0% of people come back the week after they arrive',
      isNobody: false,
    })
  })

  it('explains one row in full', () => {
    expect(retentionOf(autumn, 'week').example).toBe(
      '386 people arrived in the week of Nov 23. Two weeks later, 243 of them came back: 63%. A week that is not over stays empty.'
    )
  })

  it('speaks of days, months and quarters', () => {
    const rows = (dates: string[]) => dates.map((date) => cohort(date, 100, [50, 40])).reverse()
    expect([
      retentionOf(rows(['2026-12-07', '2026-12-08']), 'day').example,
      retentionOf(rows(['2026-10-01', '2026-11-01']), 'month').title,
      retentionOf(rows(['2026-07-01', '2026-10-01']), 'quarter').example,
    ]).toEqual([
      '100 people arrived on Dec 8. Two days later, 40 of them came back: 40%. A day that is not over stays empty.',
      '50% of people come back the month after they arrive',
      '100 people arrived in Q4 2026. Two quarters later, 40 of them came back: 40%. A quarter that is not over stays empty.',
    ])
  })

  it('follows days for a month, not for three', () => {
    const day = cohort('2026-08-01', 10, Array(90).fill(20), 90)
    expect(retentionOf([day], 'day').rows[0].shares).toHaveLength(30)
  })
})

function dates({ cohort_date }: { cohort_date: string }) {
  return { cohort_date }
}
