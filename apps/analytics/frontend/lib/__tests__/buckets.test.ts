import { describe, expect, it } from 'vitest'
import type { Granularity } from '@/types'
import {
  bucketAfter,
  bucketNames,
  bucketOf,
  buckets,
  cutEnds,
  filled,
  rangeBetween,
  sameMoment,
} from '../buckets'
import { periodOf } from '../period'

const at = (text: string) => new Date(text.includes('T') ? text : `${text}T00:00`)
const period = (from: string, to: string) => ({
  from: at(from),
  to: at(`${to}T23:59:59`),
  days: 0,
  open: false,
})

describe('buckets', () => {
  it('gives every week of thirteen, from Monday to Monday', () => {
    const weeks = buckets(period('2026-09-14', '2026-12-13'), 'week')
    expect([weeks.length, weeks[0], weeks[12]]).toEqual([13, '2026-09-14', '2026-12-07'])
  })

  it.each([
    ['month', ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01']],
    ['quarter', ['2026-07-01', '2026-10-01']],
    ['year', ['2026-01-01']],
  ] as const)('starts with the %s of the first day', (unit, starts) => {
    expect(buckets(period('2026-09-14', '2026-12-13'), unit)).toEqual(starts)
  })

  it('gives 24 hours to the day the clocks change', () => {
    const hours = buckets(period('2026-03-29', '2026-03-29'), 'hour')
    expect([hours.length, hours[2]]).toEqual([24, '2026-03-29T02'])
  })
})

describe('filled', () => {
  it('adds the days when nothing happened', () => {
    expect(filled(['2026-12-21', '2026-12-23'], 'day')).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
    ])
    expect(filled([], 'day')).toEqual([])
  })

  it('adds none when a date is wrong: there would be millions of them', () => {
    const known = ['2026-12-21', '2026-12-23', '9999-12-31']
    expect(filled(known, 'day')).toEqual(known)
  })
})

describe('bucketOf', () => {
  it.each([
    ['2026-12-07', 'week', '2026-12-07'],
    ['2026-12-07T00:00:00', 'week', '2026-12-07'],
    ['2026-12-13 09:00:00', 'hour', '2026-12-13T09'],
    ['2026-12-13T09:00:00+00:00', 'hour', '2026-12-13T09'],
  ] as const)('%s by %s is %s', (value, unit, bucket) => {
    expect(bucketOf(value, unit)).toBe(bucket)
  })
})

describe('bucketAfter', () => {
  it.each([
    ['hour', '2026-12-13T23', '2026-12-14T00'],
    ['day', '2026-12-31', '2027-01-01'],
    ['week', '2026-12-28', '2027-01-04'],
    ['month', '2026-01-01', '2026-02-01'],
  ] as const)('the %s after %s starts on %s', (unit, bucket, after) => {
    expect(bucketAfter(bucket, unit)).toBe(after)
  })
})

describe('cutEnds', () => {
  const autumn = period('2026-09-14', '2026-12-13')

  it('says which ends are not whole', () => {
    expect([
      cutEnds(autumn, 'week', at('2026-12-23')),
      cutEnds(autumn, 'month', at('2027-02-01')),
    ]).toEqual([
      { first: false, last: false, isNow: false },
      { first: true, last: true, isNow: false },
    ])
  })

  it('knows a month that is still going on', () => {
    expect(cutEnds(autumn, 'month', at('2026-12-23')).isNow).toBe(true)
  })

  it('cuts a day that is not over', () => {
    const now = at('2026-12-23T10:05')
    expect(cutEnds({ from: at('2026-12-23'), to: now, days: 1, open: true }, 'day', now)).toEqual({
      first: false,
      last: true,
      isNow: true,
    })
  })
})

describe('rangeBetween', () => {
  const NOW = at('2026-12-23T10:05')
  const inPage = (first: string, last: string, unit: Granularity, from?: string, to?: string) => {
    const page = { from: from ? at(from) : null, to: to ? at(to) : null }
    return rangeBetween(first, last, unit, periodOf(page, NOW), NOW)
  }
  const AUTUMN = ['2026-09-16', '2026-12-23'] as const

  it.each([
    ['week', '2026-11-02', '2026-11-16', '2026-11-02', '2026-11-22'],
    ['month', '2026-10-01', '2026-11-01', '2026-10-01', '2026-11-30'],
    ['day', '2026-10-01', '2026-10-02', '2026-10-01', '2026-10-02'],
  ] as const)('has whole days, by %s from %s to %s', (unit, first, last, from, to) => {
    expect(inPage(first, last, unit, ...AUTUMN)).toEqual({ from: at(from), to: at(to) })
  })

  it('stays in the period of the page, which may cut its ends', () => {
    expect(inPage('2026-09-14', '2026-12-21', 'week', ...AUTUMN)).toEqual({
      from: at('2026-09-16'),
      to: at('2026-12-23'),
    })
  })

  it('stops today when the page has everything there is', () => {
    expect(inPage('2026-04-01', '2026-12-01', 'month')).toEqual({
      from: at('2026-04-01'),
      to: at('2026-12-23'),
    })
  })

  it.each([
    ['2026-12-22T09', '2026-12-22T11', '2026-12-22T09:00', '2026-12-22T11:59:59'],
    ['2026-12-22T22', '2026-12-23T10', '2026-12-22T22:00', '2026-12-23T10:05'],
  ])('has whole hours by the hour, until now: %s to %s', (first, last, from, to) => {
    expect(inPage(first, last, 'hour', '2026-12-22', '2026-12-23')).toEqual({
      from: at(from),
      to: at(to),
    })
  })
})

describe('sameMoment', () => {
  it.each([
    ['2026-12-10', 'day', 7, '2026-12-03'],
    ['2026-12-13T09', 'hour', 1, '2026-12-12T09'],
    ['2026-12-07', 'week', 91, '2026-09-07'],
    ['2026-09-28', 'week', 90, '2026-06-29'], // Tuesday, June 30 is in that week
    ['2026-03-01', 'month', 90, '2025-12-01'],
    ['2026-01-01', 'year', 365, '2025-01-01'],
  ] as const)('%s, by %s, %s days earlier was in %s', (bucket, unit, days, then) => {
    expect(sameMoment(bucket, unit, days)).toBe(then)
  })
})

describe('bucketNames', () => {
  it.each([
    ['day', ['2026-10-19'], 'Oct 19', 'Oct 19'],
    ['week', ['2026-10-19'], 'week of Oct 19', 'Oct 19'],
    ['month', ['2026-10-01'], 'October', 'Oct'],
    ['month', ['2026-01-01', '2025-12-01'], 'January 2026', 'Jan 2026'],
    ['quarter', ['2026-10-01'], 'Q4 2026', 'Q4 2026'],
    ['year', ['2026-01-01'], '2026', '2026'],
    ['hour', ['2026-12-13T09'], 'Dec 13, 09:00', '09:00'],
    ['hour', ['2026-12-13T09', '2026-12-14T09'], 'Dec 13, 09:00', 'Dec 13, 09:00'],
    ['week', ['2026-10-19', '2024-10-21'], 'week of Oct 19, 2026', 'Oct 19, 2026'],
  ] as const)('a %s of %j is "%s", or "%s"', (unit, starts, label, tick) => {
    const names = bucketNames([...starts], unit)
    expect([names.labels[0], names.ticks[0]]).toEqual([label, tick])
  })
})
