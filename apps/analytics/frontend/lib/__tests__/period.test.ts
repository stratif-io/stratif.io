import { describe, expect, it } from 'vitest'
import {
  bestUnit,
  byEnd,
  clock,
  closer,
  dates,
  earlier,
  fit,
  parsePeriod,
  periodOf,
  presetOf,
  PRESETS,
  said,
  span,
  unitsFor,
  writePeriod,
} from '../period'

const at = (text: string) => new Date(`2026-${text.includes('T') ? text : `${text}T00:00`}`)
const NOW = at('12-23T10:05')
const range = (from: string, to: string) => ({ from: at(from), to: at(to) })
const preset = (id: string) => PRESETS.find((p) => p.id === id)!.range(NOW)

describe('clock', () => {
  it('goes to the next five minutes, so that the last event is never left out', () => {
    expect(clock(at('12-23T10:01'), 0)).toEqual(at('12-23T10:05'))
  })

  it('takes the time in UTC when it is later: the warehouse may keep that one', () => {
    expect(clock(at('12-23T10:00'), 480)).toEqual(at('12-23T18:00'))
  })
})

describe('presets', () => {
  it('counts today in the last seven days', () => {
    expect(dates(periodOf(preset('7d'), NOW))).toEqual({
      start_date: '2026-12-17',
      end_date: '2026-12-23T10:05:00',
    })
  })

  it('counts twelve whole months in the last twelve', () => {
    expect(periodOf(preset('12m'), NOW)?.days).toBe(365)
  })

  it('stops last month on its last day', () => {
    expect(dates(periodOf(preset('last_month'), NOW))).toEqual({
      start_date: '2026-11-01',
      end_date: '2026-11-30',
    })
  })

  it('has no dates for all time', () => {
    expect(dates(periodOf(preset('all_time'), NOW))).toEqual({})
  })

  it('knows a preset from its dates', () => {
    expect(presetOf(range('11-24', '12-23'), NOW)?.label).toBe('Last 30 days')
    expect(presetOf(range('11-23', '12-22'), NOW)).toBeUndefined()
  })
})

describe('earlier', () => {
  it('is as long, right before', () => {
    expect(dates(earlier(periodOf(range('09-14', '12-13'), NOW)!))).toEqual({
      start_date: '2026-06-15',
      end_date: '2026-09-13',
    })
  })

  it('stops at the same time when the last day is not over', () => {
    expect(dates(earlier(periodOf(preset('7d'), NOW)!))).toEqual({
      start_date: '2026-12-10',
      end_date: '2026-12-16T10:05:00',
    })
  })
})

describe('said', () => {
  it.each([
    [range('09-14', '12-13'), 'between', 'Sep 14 and Dec 13'],
    [range('12-13', '12-13'), 'on', 'Dec 13'],
    [range('12-23', '12-23'), '', 'today'],
    [range('12-22', '12-22'), '', 'yesterday'],
    [range('12-13T09:00', '12-13T17:30'), 'on', 'Dec 13, from 09:00 to 17:30'],
    [range('12-12T09:00', '12-13'), 'between', 'Dec 12 at 09:00 and Dec 13'],
    [{ from: null, to: null }, 'since', 'the first event'],
  ])('%j is "%s %s"', (dates, before, words) => {
    expect(said(dates, NOW)).toEqual({ before, words })
  })

  it('gives the year when it is not this one', () => {
    const later = new Date('2027-03-01T00:00')
    expect(said(range('09-14', '12-13'), later).words).toBe('Sep 14 and Dec 13, 2026')
    expect(said({ from: at('12-14'), to: later }, later).words).toBe('Dec 14, 2026 and Mar 1')
  })
})

describe('byEnd', () => {
  it('says the last day that counts once it is over', () => {
    expect(byEnd(at('11-30T23:59'), NOW)).toBe(' by Nov 30')
    expect(byEnd(at('11-30'), new Date('2027-01-02T10:00'))).toBe(' by Nov 30, 2026')
  })

  it('has nothing to say while the period goes on', () => {
    expect(byEnd(NOW, NOW)).toBe('')
  })
})

describe('span', () => {
  it.each([
    [1, 'day'],
    [7, 'week'],
    [91, '13 weeks'],
    [30, '30 days'],
  ])('%i days are "%s"', (days, words) => {
    expect(span(days)).toBe(words)
  })
})

describe('units', () => {
  it.each([
    [1, ['hour']],
    [7, ['hour', 'day']],
    [30, ['day', 'week']],
    [91, ['day', 'week', 'month']],
    [365, ['day', 'week', 'month', 'quarter']],
    [null, ['day', 'week', 'month', 'quarter', 'year']],
  ])('%s days can be cut in %j', (days, units) => {
    expect(unitsFor(days)).toEqual(units)
  })

  it('keeps the unit when it still makes sense', () => {
    expect(fit('day', 91)).toBe('day')
  })

  it.each([
    [1, 'hour'],
    [7, 'day'],
    [91, 'week'],
    [365, 'month'],
  ])('takes another one for %i days: %s', (days, unit) => {
    expect(fit('year', days)).toBe(unit)
    expect(bestUnit(days)).toBe(unit)
  })
})

describe('closer', () => {
  it.each([
    ['day', 2, 'hour'],
    ['day', 7, 'day'],
    ['week', 35, 'day'],
    ['week', 84, 'week'],
    ['month', 61, 'day'],
    ['month', 92, 'week'],
    ['year', 1461, 'month'],
    // Never less than before.
    ['day', 120, 'day'],
    ['hour', 5, 'hour'],
  ] as const)('by %s, %i days are seen by %s', (unit, days, next) => {
    expect(closer(unit, days)).toBe(next)
  })

  it('leaves out the units that a number does not have', () => {
    expect(closer('day', 2, ['hour'])).toBe('day')
  })
})

describe('in the address', () => {
  it.each([
    [range('09-14', '12-13'), { from: '2026-09-14', to: '2026-12-13' }],
    [range('09-14T09:00', '12-13T17:30'), { from: '2026-09-14T09:00', to: '2026-12-13T17:30' }],
    // The end of an hour, without which its last events are lost.
    [
      range('12-13T09:00', '12-13T17:59:59'),
      { from: '2026-12-13T09:00', to: '2026-12-13T17:59:59' },
    ],
    [{ from: null, to: null }, { period: 'all' }],
  ])('%j comes back as it was', (dates, address) => {
    expect(writePeriod(dates)).toEqual(address)
    expect(parsePeriod(new URLSearchParams(writePeriod(dates)))).toEqual(dates)
  })

  it('is nothing when the dates are not dates', () => {
    expect(parsePeriod(new URLSearchParams({ from: 'yesterday', to: '2026-12-13' }))).toBeNull()
  })
})
