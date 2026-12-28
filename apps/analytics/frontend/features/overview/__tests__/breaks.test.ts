import { describe, expect, it } from 'vitest'
import type { Break, BrokenStep, PeopleLeaving } from '@/types'
import { detailOf, proofOf, saysOf, titleOf, wayTo } from '../breaks'

const about = {
  properties: [
    { name: 'app_version', label: 'app version', category: 'other' },
    { name: 'country', label: 'country', category: 'geography' },
    { name: 'platform', label: 'platform', category: 'device' },
    { name: 'plan', label: 'plan', category: 'user' },
    { name: 'is_member', label: 'is member', category: 'user' },
  ],
  analyses: [],
  now: new Date(2026, 11, 27, 15),
}
const STEP: BrokenStep = {
  kind: 'step',
  start: 'Opened checkout',
  end: 'Paid',
  group: { platform: 'Android' },
  from: '2026-11-16',
  to: '2026-12-26',
  people: 1300,
  times: 2500,
  share: 0.42,
  elsewhere: 0.9,
  before: 0.94,
  weeks: [],
  sql: '',
}
const LEAVING: PeopleLeaving = {
  kind: 'people',
  group: { plan: 'Team' },
  from: '2026-11-15',
  to: '2026-12-26',
  came: { from: '2026-10-18', to: '2026-11-14' },
  away: { from: '2026-12-13', to: '2026-12-26' },
  people: 300,
  gone: 260,
  elsewhere: 0.11,
  weeks: [],
  sql: '',
}
const step = (more: Partial<BrokenStep>): BrokenStep => ({ ...STEP, ...more })
/** What people read, with the number that they can click between brackets. */
const read = (one: Break) =>
  saysOf(one, about)
    .map((piece) => (typeof piece === 'string' ? piece : `[${piece.text}]`))
    .join('')

describe('a step that people no longer end', () => {
  it('says where, how often, and against what', () => {
    expect(titleOf(STEP, about)).toBe(
      'On Android, “Opened checkout” leads to “Paid” 42% of the time, against 90% elsewhere'
    )
    expect(detailOf(STEP, about)).toBe(
      'Since Nov 16, 1,300 people did “Opened checkout” 2,500 times. Before, it led to “Paid” within a day 94% of the time.'
    )
  })

  it.each([
    [
      { app_version: '5.2', platform: 'Android', country: 'FR' },
      'On Android in France with app version 5.2',
    ],
    [{ plan: 'Team', app_version: '5.2' }, 'With plan Team and app version 5.2'],
    [
      { is_member: 'true', plan: 'Team', app_version: '5' },
      'With “is member” true, plan Team and app version 5',
    ],
  ])('says the place first, then what these people have: %j', (group, said) => {
    expect(titleOf(step({ group }), about)).toBe(
      `${said}, “Opened checkout” leads to “Paid” 42% of the time, against 90% elsewhere`
    )
  })

  it('compares everybody with the past', () => {
    const everybody = step({ group: {}, elsewhere: null })
    expect(titleOf(everybody, about)).toBe(
      '“Opened checkout” leads to “Paid” 42% of the time, against 94% before'
    )
    expect(detailOf(everybody, about)).toBe(
      'Since Nov 16, 1,300 people did “Opened checkout” 2,500 times.'
    )
  })

  it('compares a group with its past when there is almost nobody else', () => {
    expect(titleOf(step({ elsewhere: null }), about)).toBe(
      'On Android, “Opened checkout” leads to “Paid” 42% of the time, against 94% before'
    )
  })

  it('has nothing before a new version, and does not count twice', () => {
    expect(detailOf(step({ before: null, people: 46, times: 46 }), about)).toBe(
      'Since Nov 16, 46 people did “Opened checkout”.'
    )
  })

  it('has a word for a step that nobody ends', () => {
    expect(titleOf(step({ share: 0, elsewhere: 0.59 }), about)).toBe(
      'On Android, “Opened checkout” never leads to “Paid”, against 59% of the time elsewhere'
    )
  })

  it('sees a page', () => {
    const pages = step({ start: '/pricing', end: '/signup' })
    expect(titleOf(pages, about)).toBe(
      'On Android, /pricing leads to /signup 42% of the time, against 90% elsewhere'
    )
    expect(detailOf(pages, about)).toBe(
      'Since Nov 16, 1,300 people saw /pricing 2,500 times. Before, it led to /signup within a day 94% of the time.'
    )
  })

  it('goes to those who did the first step, there, since then', () => {
    expect(read(STEP)).toBe(
      'On Android, “Opened checkout” leads to “Paid” 42% of the time, against 90% elsewhere. Since Nov 16, [1,300 people] did “Opened checkout”.'
    )
    expect(wayTo(STEP)).toEqual({
      days: { from: '2026-11-16', to: '2026-12-26' },
      filters: { platform: 'Android' },
      thread: [{ did: 'Opened checkout' }],
    })
  })

  it('does not cut a value in two, where a condition would', () => {
    const { filters, thread } = wayTo(
      step({ group: { country: 'FR', platform: 'Android | Google Play' } })
    )
    expect(filters).toEqual({ country: 'FR' })
    expect(thread).toEqual([
      { did: 'Opened checkout' },
      { is: 'platform', value: 'Android | Google Play', event: 'Opened checkout' },
    ])
  })

  it('has its proof in the funnel, next to the others', () => {
    const days = { from: '2026-11-16', to: '2026-12-26' }
    const words = { events: 'Opened checkout,Paid', optional: null }
    expect(proofOf(STEP)).toEqual({
      days,
      filters: {},
      words: { ...words, by: 'platform', group: 'Android' },
    })
    // The others are on Android too: all those who have 5.2 may be.
    expect(proofOf(step({ group: { platform: 'Android', app_version: '5.2' } }))).toEqual({
      days,
      filters: { platform: 'Android' },
      words: { ...words, by: 'app_version', group: '5.2' },
    })
    expect(proofOf(step({ group: {}, elsewhere: null }))).toEqual({ days, filters: {}, words })
  })

  it('where a value is not cut in two either', () => {
    const { words, filters } = proofOf(
      step({ group: { country: 'FR', platform: 'Android | Google Play' } })
    )
    expect(words).toMatchObject({ by: 'platform', group: 'Android | Google Play' })
    expect(filters).toEqual({ country: 'FR' })
  })
})

describe('people who no longer come', () => {
  it('says who, how many, and against what', () => {
    expect(titleOf(LEAVING, about)).toBe(
      '260 of the 300 people with plan Team stopped coming, against 11% of the others'
    )
    expect(detailOf(LEAVING, about)).toBe(
      'They came between Oct 18 and Nov 14, and not once since Dec 13.'
    )
  })

  it('says nothing of what comes after the page', () => {
    const until = new Date(2026, 11, 26)
    expect(detailOf(LEAVING, { ...about, until })).toBe(
      'They came between Oct 18 and Nov 14, and not once between Dec 13 and Dec 26.'
    )
    expect(detailOf(STEP, { ...about, until })).toBe(
      'Between Nov 16 and Dec 26, 1,300 people did “Opened checkout” 2,500 times. Before, it led to “Paid” within a day 94% of the time.'
    )
    expect(titleOf(STEP, { ...about, until })).toBe(
      'On Android, “Opened checkout” led to “Paid” 42% of the time, against 90% elsewhere'
    )
  })

  it('says until when it counts, when the last days are not loaded yet', () => {
    const late = { to: '2026-12-23' }
    expect(detailOf(step({ ...late, before: null }), about)).toBe(
      'Between Nov 16 and Dec 23, 1,300 people did “Opened checkout” 2,500 times.'
    )
    expect(titleOf(step(late), about)).toBe(titleOf(STEP, about))
    const away = { ...LEAVING.away, ...late }
    expect(detailOf({ ...LEAVING, away }, about)).toBe(
      'They came between Oct 18 and Nov 14, and not once between Dec 13 and Dec 23.'
    )
  })

  it('has a word for a single day', () => {
    const yesterday = step({ from: '2026-12-26', before: null })
    expect(detailOf(yesterday, { ...about, until: new Date(2026, 11, 26) })).toBe(
      'Yesterday, 1,300 people did “Opened checkout” 2,500 times.'
    )
  })

  it('says nothing of today when the warehouse stopped weeks ago', () => {
    const now = new Date(2027, 0, 20)
    expect(detailOf(LEAVING, { ...about, now })).toBe(
      'They came between Oct 18 and Nov 14, 2026, and not once between Dec 13 and Dec 26, 2026.'
    )
    expect(titleOf(step({ share: 0 }), { ...about, now })).toBe(
      'On Android, “Opened checkout” never led to “Paid”, against 90% of the time elsewhere'
    )
  })

  it('goes to them', () => {
    expect(read(LEAVING)).toBe(
      '[260 of the 300 people] with plan Team who came between Oct 18 and Nov 14 stopped coming, against 11% of the others.'
    )
    expect(wayTo(LEAVING)).toEqual({
      days: { from: '2026-10-18', to: '2026-12-26' },
      filters: {},
      thread: [
        { from: '2026-10-18', to: '2026-11-14' },
        { is: 'plan', value: 'Team' },
        { from: '2026-12-13', to: '2026-12-26', not: true },
      ],
    })
  })
})
