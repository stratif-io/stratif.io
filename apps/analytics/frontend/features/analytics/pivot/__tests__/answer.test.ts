import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/conditions'
import { periodOf } from '@/lib/period'
import { measuresOf } from '../../trends/measures'
import { MOST, arranged, pivotOf, type PivotInput } from '../answer'

/** Long after every event of these tests: each of their weeks is over. */
const NOW = new Date(2027, 0, 20, 10)
const [EVENTS, PEOPLE, AVERAGE] = measuresOf([{ value: 'price', label: 'Price' }], [])
const WEEK: Property = { name: 'week', label: 'week', category: 'time' }
const WEEKDAY: Property = { name: 'day_of_week', label: 'day of the week', category: 'time' }
const COUNTRY: Property = { name: 'country', label: 'country', category: 'geography' }

function pivot(input: Partial<PivotInput> = {}) {
  const table = pivotOf({
    measures: [EVENTS, PEOPLE],
    rows: [WEEK],
    columns: [],
    total: { count_events: 300, unique_users: 40 },
    byRow: [
      { week: '2026-11-30', count_events: 200, unique_users: 35 },
      { week: '2026-12-07', count_events: 100, unique_users: 20 },
    ],
    byColumn: [],
    cells: [],
    period: null,
    now: NOW,
    ...input,
  })
  return { ...table, detail: arranged(table, null).detail }
}

/** Events per week and per country: nothing in Spain in the week of Dec 7. */
const byCountry = (input: Partial<PivotInput> = {}) =>
  pivot({
    measures: [EVENTS],
    columns: [COUNTRY],
    byColumn: [
      { country: 'FR', count_events: 210 },
      { country: 'ES', count_events: 90 },
    ],
    cells: [
      { week: '2026-11-30', country: 'FR', count_events: 110 },
      { week: '2026-11-30', country: 'ES', count_events: 90 },
      { week: '2026-12-07', country: 'FR', count_events: 100 },
    ],
    ...input,
  })

const names = ({ heads }: ReturnType<typeof pivot>) =>
  heads.map(({ name, group }) => (group ? `${group}: ${name}` : name))
const table = ({ lines }: ReturnType<typeof pivot>) =>
  lines.map((line) => [...line.names, ...line.numbers])

describe('the answer', () => {
  it('says how many there are, and which row has the most', () => {
    expect(pivot()).toMatchObject({
      title: '300 events and 40 people',
      detail: 'The top week is Nov 30, with 200 events.',
    })
  })

  it('says how high a number is', () => {
    const { title, detail } = pivot({
      measures: [AVERAGE],
      rows: [COUNTRY],
      total: { avg_price: 12.5 },
      byRow: [
        { country: 'FR', avg_price: 20 },
        { country: 'ES', avg_price: 10 },
      ],
    })
    expect([title, detail]).toEqual([
      'An average price of 12.5',
      'The top country is France, with an average price of 20.',
    ])
  })

  it('has nothing to compare in a single row', () => {
    expect(pivot({ rows: [], byRow: [] }).detail).toBe('')
  })

  it('is empty when nothing happened', () => {
    expect(pivot({ total: { count_events: 0, unique_users: 0 }, byRow: [] }).isEmpty).toBe(true)
  })

  it('says when there was too much to show', () => {
    const byRow = Array.from({ length: MOST.rows }, (_, i) => ({
      country: `${i}`,
      count_events: MOST.rows - i,
    }))
    expect(pivot({ rows: [COUNTRY], byRow }).detail).toBe(
      'The top country is 0, with 5,000 events. Only the top 5,000 are here.'
    )
  })
})

describe('the table', () => {
  it('starts with the last week', () => {
    expect(names(pivot())).toEqual(['Week', 'Events', 'People'])
    expect(table(pivot())).toEqual([
      ['Dec 7', 100, 20],
      ['Nov 30', 200, 35],
    ])
  })

  it('starts a week on Monday', () => {
    const byRow = [0, 1, 6].map((day_of_week) => ({ day_of_week, count_events: 1 }))
    expect(pivot({ rows: [WEEKDAY], byRow }).lines.map((line) => line.names[0])).toEqual([
      'Monday',
      'Saturday',
      'Sunday',
    ])
  })

  it('has a column for each value, after the one for all of them', () => {
    expect(names(byCountry())).toEqual(['Week', 'All', 'France', 'Spain'])
    expect(table(byCountry())).toEqual([
      ['Dec 7', 100, 100, 0],
      ['Nov 30', 200, 110, 90],
    ])
    expect(byCountry().total).toEqual([300, 210, 90])
  })

  it('shows what a country looks like, in a row and in a column', () => {
    const byRow = [{ country: 'ES', count_events: 90 }]
    expect([
      pivot({ rows: [COUNTRY], byRow }).lines[0].icons,
      byCountry().heads.map(({ icon }) => icon),
    ]).toEqual([['flags/es'], [undefined, undefined, 'flags/fr', 'flags/es']])
  })

  it('has several numbers under each value', () => {
    expect(names(byCountry({ measures: [EVENTS, PEOPLE] }))).toEqual([
      'Week',
      'All: Events',
      'All: People',
      'France: Events',
      'France: People',
      'Spain: Events',
      'Spain: People',
    ])
  })

  it('puts the weeks of its columns in order', () => {
    const { heads } = pivot({
      rows: [COUNTRY],
      columns: [WEEK],
      byColumn: [
        { week: '2026-12-07', count_events: 9 },
        { week: '2026-11-30', count_events: 3 },
      ],
    })
    expect(heads.map(({ group }) => group)).toEqual([
      undefined,
      'All',
      'All',
      'Nov 30',
      'Nov 30',
      'Dec 7',
      'Dec 7',
    ])
  })

  describe('when nothing happened on some days', () => {
    const DAY: Property = { name: 'date', label: 'day', category: 'time' }
    const HOURS: Property = { name: 'hour_bucket', label: 'hour', category: 'time' }
    const period = periodOf({ from: new Date(2026, 11, 21), to: new Date(2026, 11, 25) }, NOW)
    const days = [
      { date: '2026-12-21', count_events: 5, unique_users: 2 },
      { date: '2026-12-23', count_events: 9, unique_users: 3 },
    ]
    const titles = ({ heads }: ReturnType<typeof pivot>) => [
      ...new Set(heads.map(({ group }) => group)),
    ]

    it('has a row for each of them', () => {
      const shown = pivot({ rows: [DAY], byRow: days, measures: [EVENTS, AVERAGE], period })
      expect(table(shown)).toEqual([
        ['Dec 25', 0, null],
        ['Dec 24', 0, null],
        ['Dec 23', 9, null],
        ['Dec 22', 0, null],
        ['Dec 21', 5, null],
      ])
      expect(shown.detail).toBe('The top day is Dec 21, with 5 events.')
    })

    it('has a column for each of them, from the first event when the period is everything', () => {
      const columns = { rows: [COUNTRY], byRow: [], columns: [DAY], byColumn: days }
      expect(titles(pivot({ ...columns, period }))).toEqual([
        ...[undefined, 'All', 'Dec 21', 'Dec 22', 'Dec 23', 'Dec 24', 'Dec 25'],
      ])
      expect(titles(pivot({ ...columns, period: null }))).toEqual([
        ...[undefined, 'All', 'Dec 21', 'Dec 22', 'Dec 23'],
      ])
    })

    it('has only the days that count, when there are more than the table can hold', () => {
      const quarter = periodOf({ from: new Date(2026, 9, 1), to: new Date(2026, 11, 31) }, NOW)
      const input = { rows: [COUNTRY], byRow: [], columns: [DAY], byColumn: days, period: quarter }
      expect(titles(pivot(input))).toEqual([undefined, 'All', 'Dec 21', 'Dec 23'])
    })

    it('says the day of an hour, unless they are all of the same day', () => {
      const hours = (...times: string[]) =>
        titles(
          pivot({
            rows: [COUNTRY],
            byRow: [],
            columns: [HOURS],
            byColumn: times.map((hour_bucket) => ({ hour_bucket, count_events: 1 })),
          })
        ).slice(2)
      expect(hours('2026-12-26T22:00:00', '2026-12-27T00:00:00')).toEqual([
        ...['Dec 26, 22:00', 'Dec 26, 23:00', 'Dec 27, 00:00'],
      ])
      expect(hours('2026-12-27T06:00:00', '2026-12-27T07:00:00')).toEqual(['06:00', '07:00'])
    })
  })

  it('does not take what it was not told for nothing', () => {
    const cells = Array.from({ length: MOST.cells }, () => ({
      week: '2026-11-30',
      country: 'FR',
      count_events: 5,
    }))
    const { detail, lines } = byCountry({ cells })
    expect(lines[0].numbers).toEqual([100, null, null])
    expect(detail).toMatch(/The smallest numbers are left out\.$/)
  })
})

describe('another order', () => {
  const order = (word: string | null) =>
    arranged(byCountry(), word).lines.map((line) => line.names[0])

  it('goes by any column, both ways', () => {
    expect([order('ES count_events'), order('-ES count_events')]).toEqual([
      ['Dec 7', 'Nov 30'],
      ['Nov 30', 'Dec 7'],
    ])
  })

  it('goes by date, not by the name of the date', () => {
    expect(order('week')).toEqual(['Nov 30', 'Dec 7'])
  })

  it('stays as it was for a column that is not there', () => {
    expect(order('-IT count_events')).toEqual(['Dec 7', 'Nov 30'])
  })
})

describe('the sentence of another order', () => {
  const SOURCE: Property = { name: 'source', label: 'source', category: 'marketing' }
  const bySource = (input: Partial<PivotInput> = {}) =>
    pivot({
      measures: [AVERAGE, EVENTS],
      rows: [SOURCE],
      byRow: [
        { source: 'facebook', avg_price: 40, count_events: 9 },
        { source: 'newsletter', avg_price: 30, count_events: 200 },
      ],
      ...input,
    })
  const said = (word: string | null, table = bySource()) => arranged(table, word).detail

  it('names the first line of the table', () => {
    expect([said(null), said('-avg:price'), said('-count_events'), said('count_events')]).toEqual([
      'The top source is facebook, with an average price of 40.',
      'The top source is facebook, with an average price of 40.',
      'The top source is newsletter, with 200 events.',
      'The lowest source is facebook, with 9 events.',
    ])
  })

  it('stays the same when the lines go by their name', () => {
    expect(said('source')).toBe('The top source is facebook, with an average price of 40.')
  })

  it('says of which column the number is', () => {
    expect(said('-FR count_events', byCountry())).toBe(
      'The top week is Nov 30, with 110 events for France.'
    )
  })

  it('has nothing to say of a table without rows', () => {
    const nothing = bySource({ byRow: [] })
    expect(arranged(nothing, '-count_events')).toEqual({ lines: [], detail: '' })
  })

  it('names no single one when several have the same number', () => {
    const [facebook, newsletter] = [
      { source: 'facebook', avg_price: 40, count_events: 9 },
      { source: 'newsletter', avg_price: 40, count_events: 9 },
    ]
    const google = { source: 'google', avg_price: 10, count_events: 200 }
    const table = bySource({ byRow: [facebook, newsletter, google] })
    expect([said(null, table), said('count_events', table), said('-count_events', table)]).toEqual([
      'One of the 2 highest is facebook, with an average price of 40.',
      'One of the 2 lowest is facebook, with 9 events.',
      'The top source is google, with 200 events.',
    ])
    expect(said('count_events', bySource({ byRow: [facebook, newsletter] }))).toBe('')
  })

  it('says that a week is not over', () => {
    const now = new Date(2026, 11, 23, 10)
    const weeks = [
      { week: '2026-12-14', count_events: 102, unique_users: 20 },
      { week: '2026-12-21', count_events: 31, unique_users: 9 },
    ]
    const table = pivot({ byRow: weeks, now })
    expect(table.lines.map(({ names }) => names)).toEqual([['Dec 21 so far'], ['Dec 14']])
    expect(said('count_events', table)).toBe('The lowest week is Dec 21 so far, with 31 events.')
    const period = periodOf({ from: new Date(2026, 11, 16), to: now }, now)
    const inPart = pivot({ byRow: weeks, now, period })
    expect(inPart.lines.map(({ names }) => names)).toEqual([['Dec 21 so far'], ['Dec 14 in part']])
  })

  it('does not put first what is only first among those that are here', () => {
    const byRow = Array.from({ length: MOST.rows }, (_, i) => ({
      source: `${i}`,
      avg_price: MOST.rows - i,
      count_events: i,
    }))
    expect(said('-count_events', bySource({ byRow }))).toBe(
      'The top source is 0, with an average price of 5,000. Only the top 5,000 are here.'
    )
  })
})
