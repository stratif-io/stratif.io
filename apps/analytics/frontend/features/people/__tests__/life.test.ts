import { describe, expect, it } from 'vitest'
import type { Event } from '@/types'
import { momentsOf, placeOfVisit, saidLife, saidVisit, visitsOf } from '../life'

const NOW = new Date('2026-12-23T10:02')
const did = (event_name: string, timestamp: string): Event => ({
  user_id: 'miles_ellison',
  event_name,
  timestamp,
  properties: {},
})
/** The way the server gives them: the last one first. */
const events = (...all: [name: string, timestamp: string][]) =>
  all.map(([name, timestamp]) => did(name, timestamp)).reverse()
const visits = (steps: string[], ...all: [name: string, timestamp: string][]) =>
  visitsOf(momentsOf(events(...all), steps), 30)

const LIFE: [string, string][] = [
  ['Signed up', '2026-11-26T16:47:37'],
  ['Created project', '2026-11-26T16:51:46'],
  ['Created project', '2026-12-03T21:14:54'],
  ['Upgraded plan', '2026-12-03T21:25:33'],
  ['Opened project', '2026-12-13T23:50:31'],
]
const STEPS = ['Signed up', 'Created project', 'Upgraded plan']

describe('What somebody did', () => {
  it('goes from the first event to the last, at the time the warehouse wrote', () => {
    const moments = momentsOf(
      events(
        ['Signed up', '2026-03-29 02:30:00'],
        ['Opened project', '2026-12-13T23:51:30.674369']
      ),
      []
    )
    expect(moments.map(({ name, at }) => [name, new Date(at).toISOString()])).toEqual([
      ['Signed up', '2026-03-29T02:30:00.000Z'],
      ['Opened project', '2026-12-13T23:51:30.000Z'],
    ])
  })

  it('marks the first time they did each step', () => {
    expect(momentsOf(events(...LIFE), STEPS).map(({ isFirst }) => isFirst)).toEqual([
      true,
      true,
      false,
      true,
      false,
    ])
  })

  it('is cut into visits when nothing happens for longer than that, the last visit first', () => {
    const all = visits(
      [],
      ['a', '2026-12-13T10:00:00'],
      ['b', '2026-12-13T10:30:00'],
      ['c', '2026-12-13T11:00:01']
    )
    expect(all.map((visit) => visit.map(({ name }) => name))).toEqual([['c'], ['a', 'b']])
  })

  it('opens on the last visit where they did a step for the first time', () => {
    expect(placeOfVisit(visits(STEPS, ...LIFE))).toBe(1)
  })

  it('opens on the last visit when no step stands out', () => {
    expect(placeOfVisit(visits([], ...LIFE))).toBe(0)
  })

  it('opens on the last visit when the other one is too far down to be seen', () => {
    const daily = Array.from({ length: 12 }, (_, i): [string, string] => [
      i ? 'Opened project' : 'Signed up',
      `2026-12-${10 + i}T10:00:00`,
    ])
    expect(placeOfVisit(visits(STEPS, ...daily))).toBe(0)
  })
})

describe('In words', () => {
  const said = (isAll: boolean, ...all: [string, string][]) =>
    saidLife(visits(STEPS, ...all), isAll, NOW)

  it.each([
    { said: said(true, ...LIFE), is: '5 events in 3 visits, from Nov 26 to Dec 13.' },
    { said: said(true, LIFE[0]), is: '1 event in 1 visit, on Nov 26.' },
    {
      said: said(true, ['Signed up', '2025-12-31T23:00:00'], ...LIFE),
      is: '6 events in 4 visits, from Dec 31, 2025 to Dec 13.',
    },
    {
      said: said(false, ...LIFE),
      is: 'The last 5 events, in 3 visits, from Nov 26 to Dec 13.',
    },
  ])('$is', ({ said, is }) => expect(said).toBe(is))

  it('says when a visit started, and how long it was', () => {
    expect(visits([], ...LIFE).map(saidVisit)).toEqual(['23:50', '21:14, 10m 39s', '16:47, 4m 09s'])
  })
})
