import { describe, expect, it } from 'vitest'
import { brief, changeOf, comingBack, duration, eventName, often, signed, versus } from '../words'

describe('often', () => {
  it.each([
    [1234.4, 'day', '1,234 people a day'],
    [2.44, 'Monday', '2.4 people on a Monday'],
    [1, 'day', '1 person a day'],
    [0.8, 'day', '0.8 people a day'],
    [0.24, 'day', '1 person every 4 days'],
    [0.5, 'Monday', '1 person every 2 Mondays'],
    [0, 'day', 'nobody'],
  ])('%s on average each %s is "%s"', (average, day, words) => {
    expect(often(average, day)).toBe(words)
  })
})

describe('eventName', () => {
  it('leaves the numbers of a sentence where they are, whatever the way it is written', () => {
    expect(eventName('Signed up')).toBe('“Signed up”')
    expect(eventName('دفع')).toBe('“\u2068دفع\u2069”')
  })
})

describe('comingBack', () => {
  it.each([
    [undefined, ''],
    ['signup', 'Here, to come back is to do “signup” again.'],
    ['/demo|signup', 'Here, to come back is to see /demo or do “signup” again.'],
    ['a|b|c', 'Here, to come back is to do one of these 3 events again.'],
  ])('on a page about %s, says "%s"', (events, words) => {
    expect(comingBack(events)).toBe(words)
  })
})

describe('changeOf', () => {
  it.each([
    [150, 100, 0.5],
    [50, 100, -0.5],
    [10, 0, null],
    [10, undefined, null],
    [-20, -10, null], // it has not doubled: it fell
  ])('from %s to %s is %s', (now, before, change) => {
    expect(changeOf(now, before)).toBe(change)
  })
})

describe('signed', () => {
  it.each([
    [0.489, '+49%'],
    [-0.03, '−3%'],
    [-1, '−100%'],
    [-0.998, '−99%'], // there is somebody left
    [0.004, 'no change'],
    [null, ''],
    [12.4, '+1,240%'],
  ])('%s is "%s"', (change, words) => {
    expect(signed(change)).toBe(words)
  })
})

describe('versus', () => {
  it.each([
    [0.49, 91, ', 49% more than in the 13 weeks before'],
    [-0.1, 7, ', 10% fewer than in the week before'],
    [0.001, 30, ', as many as in the 30 days before'],
    [0.12, 1, ', 12% more than the day before'],
    [null, 91, ''],
  ])('%s over %i days is "%s"', (change, days, words) => {
    expect(versus(change, days)).toBe(words)
  })

  it('takes other words for what is not a number of things', () => {
    expect(versus(0.2, 7, { up: 'higher', down: 'lower', same: 'the same' })).toBe(
      ', 20% higher than in the week before'
    )
  })
})

describe('brief', () => {
  it.each([
    [0, '0 ms'],
    [412.3, '412 ms'],
    [999.6, '1.0 s'],
    [1449, '1.4 s'],
    [75_000, '75.0 s'],
  ])('%s milliseconds are "%s"', (ms, words) => {
    expect(brief(ms)).toBe(words)
  })
})

describe('duration', () => {
  it.each([
    [45.4, '45s'],
    [185, '3m 05s'],
    [7500, '2h 05m'],
    [200000, '2.3 days'],
    [59.7, '1m 00s'],
  ])('%s seconds are "%s"', (seconds, words) => {
    expect(duration(seconds)).toBe(words)
  })
})
