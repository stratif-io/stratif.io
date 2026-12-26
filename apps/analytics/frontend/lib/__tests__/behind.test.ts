import { describe, expect, it } from 'vitest'
import type { Analysis, Stitch } from '@/types'
import { saidLine, title } from '../thread'

const properties = [
  { name: 'country', label: 'country', category: 'geography' },
  { name: 'os', label: 'OS', category: 'device' },
  { name: 'referrer', label: 'referrer', category: 'marketing' },
  { name: 'plan', label: 'plan', category: 'other' },
  { name: 'event_name', label: 'event', category: 'other' },
]
const [unit, event] = [{ kind: 'unit' } as const, { kind: 'event' } as const]

/** What the server says of the people of each one. */
const ANALYSES = [
  {
    id: 'habits',
    words: { unit, event },
    people: { People: 'did {event} during {row} different {unit}s' },
  },
  {
    id: 'sources',
    words: { by: { kind: 'property', categories: [] }, event },
    people: {
      'New people': 'first came {row}',
      'Then did it': 'first came {row} and then did {event}',
    },
  },
  {
    id: 'lifecycle',
    words: { unit },
    people: {
      'Here again': 'came {row} and the {unit} before',
      Back: 'came back {row} after at least a {unit} away',
      New: 'came for the first time {row}',
      Gone: 'did not come {row} but did the {unit} before',
    },
  },
  {
    id: 'delays',
    words: { start: event, end: event },
    people: { People: 'did {end} {row} after {start}' },
  },
  { id: 'signals', words: { event }, people: { People: 'did {row} before any {event}' } },
] as unknown as Analysis[]

const about = { properties, now: new Date(2026, 11, 26, 15), analyses: ANALYSES }
const said = (stitch: object, number = 40) => saidLine([stitch as Stitch], number, about)

const times = (row: string, more: object = {}) => ({
  analysis: 'habits',
  count: 'People',
  row,
  ...more,
})
const from = (by: string, row: string | null, more: object = {}) => ({
  analysis: 'sources',
  count: 'New people',
  row,
  words: { by, event: 'signup' },
  ...more,
})
const life = (count: string, row: string, unit?: string) => ({
  analysis: 'lifecycle',
  count,
  row,
  unit,
})

describe('the people behind a number of an analysis', () => {
  it.each([
    [times('3', { unit: 'week' }), 'came during 3 different weeks'],
    [times('1', { unit: 'week' }), 'came during a single week'],
    [
      times('31 or more', { words: { event: 'export' } }),
      'did “export” during 31 or more different days',
    ],
    [times('2', { words: { event: '/demo' } }), 'saw /demo during 2 different days'],

    [from('referrer', 'google.com'), 'first came from google.com'],
    [from('referrer', null), 'first came directly or from an unknown referrer'],
    [from('country', 'US'), 'first came from the United States'],
    [from('country', null), 'first came from an unknown country'],
    [from('os', 'Linux'), 'first came on Linux'],
    [from('os', null), 'first came on an unknown OS'],
    [from('plan', 'Team'), 'first came with plan Team'],
    [from('plan', null), 'first came with no known plan'],
    [from('event_name', '/demo'), 'first saw /demo'],
    [
      from('referrer', 'google.com', { count: 'Then did it' }),
      'first came from google.com and then did “signup”',
    ],

    [life('New', '2026-12-07', 'week'), 'came for the first time in the week of Dec 7'],
    [life('New', '2026-12-07'), 'came for the first time on Dec 7'],
    [life('New', '2025-12-07'), 'came for the first time on Dec 7, 2025'],
    [life('Here again', '2026-12-01', 'month'), 'came in December and the month before'],
    [life('Here again', '2025-12-01', 'month'), 'came in December 2025 and the month before'],
    [
      life('Gone', '2025-12-08', 'week'),
      'did not come in the week of Dec 8, 2025 but did the week before',
    ],
    [life('Gone', '2026-10-01', 'quarter'), 'did not come in Q4 2026 but did the quarter before'],
    [life('New', '2025-01-01', 'year'), 'came for the first time in 2025'],

    [
      { ...times('1 to 7 days'), analysis: 'delays', words: { start: '/demo', end: 'signup' } },
      'did “signup” 1 to 7 days after /demo',
    ],
    [
      { ...times('export'), analysis: 'signals', words: { event: 'signup' } },
      'did “export” before any “signup”',
    ],
  ])('says %j', (stitch, words) => {
    expect(said(stitch)).toBe(`of them ${words}`)
  })

  it.each([
    ['New', 'signup', 'did “signup” for the first time in the week of Dec 7'],
    ['Gone', '/demo', 'did not see /demo in the week of Dec 7 but did the week before'],
    ['Here again', '/demo|a', 'saw /demo or did “a” in the week of Dec 7 and the week before'],
    ['Gone', '/demo|a', 'did not see /demo or do “a” in the week of Dec 7 but did the week before'],
    ['Back', 'a|b|c', 'did one of 3 events again in the week of Dec 7 after at least a week away'],
    ['Gone', 'a|b|c', 'did none of 3 events in the week of Dec 7 but did the week before'],
  ])('says what they did when only some events count: %s, %s', (count, events, words) => {
    const stitch = { ...life(count, '2026-12-07', 'week'), filters: { event_name: events } }
    expect(said(stitch)).toBe(`of them ${words}`)
  })

  it('takes the words of an event as they are', () => {
    const odd = 'pay {unit} $& {row}'
    expect(said(times('2', { words: { event: odd } }))).toBe(
      `of them did “${odd}” during 2 different days`
    )
  })

  it('can be left out', () => {
    const others = { ...from('referrer', 'google.com'), not: true }
    expect(said(others)).toBe('of them were not among those who first came from google.com')
    expect(said(others, 1)).toBe('of them was not among those who first came from google.com')
  })

  it('goes with the other stitches', () => {
    const thread = [from('referrer', 'google.com'), { is: 'country', value: 'IS' }] as Stitch[]
    expect(title(thread, [3000, 500, 350], about)).toBe(
      '350 of the 500 people who first came from google.com were in Iceland'
    )
  })

  it('has words even before the analyses are known', () => {
    const early = { ...about, analyses: [] }
    expect(saidLine([times('3') as Stitch], 40, early)).toBe('of them were counted there')
  })
})
