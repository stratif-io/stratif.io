import { describe, expect, it } from 'vitest'
import type { Break, ChangedReturn, ChangedStep, PeopleLeaving, SourceStopped } from '@/types'
import { nextOf, wayTo } from '../ways'

const about = {
  properties: [
    { name: 'channel', label: 'channel', category: 'marketing' },
    { name: 'platform', label: 'platform', category: 'device' },
    { name: 'app_version', label: 'app version', category: 'other' },
  ],
  analyses: [],
  now: new Date(2026, 11, 27, 15),
}
const DAYS = { from: '2026-11-16', to: '2026-12-26' }
const SEEN = { from: '2026-09-27', to: '2026-12-26' } // since the first week of the figure
const OFTEN = {
  ...DAYS,
  group: { platform: 'Android' },
  people: 1300,
  share: 0.42,
  elsewhere: 0.9,
  before: 0.94,
  weeks: [{ from: SEEN.from, share: 0.9, elsewhere: 0.9 }],
  sql: '',
}
const STEP: ChangedStep = { ...OFTEN, kind: 'step', start: 'Opened checkout', end: 'Paid' }
const RETURN: ChangedReturn = { ...OFTEN, kind: 'return' }
const EVERYBODY = {
  group: {},
  elsewhere: null,
  because: {
    group: { channel: 'Ads' },
    people: 800,
    part: 0.6,
    part_before: 0.25,
    share: 0.4,
    share_before: 0.4,
    elsewhere: 0.75,
  },
}
const LEAVING: PeopleLeaving = {
  ...DAYS,
  kind: 'people',
  group: { plan: 'Team' },
  came: { from: '2026-10-18', to: '2026-11-14' },
  away: { from: '2026-12-13', to: '2026-12-26' },
  people: 300,
  gone: 260,
  elsewhere: 0.11,
  weeks: [],
  sql: '',
}
const STOPPED: SourceStopped = {
  ...DAYS,
  kind: 'source',
  group: { channel: 'Ads' },
  people: 20,
  before: 250,
  also: [],
  gained: null,
  weeks: [{ from: SEEN.from, people: 250, gained: null }],
  sql: '',
}
const FUNNEL = { events: 'Opened checkout,Paid', optional: null }
const cut = { country: 'FR', platform: 'Android | Google Play' }

/** Those who came from this place the first time. */
const newFrom = (by: string, row: string) => ({
  ...{ analysis: 'sources', count: 'New people' },
  ...{ row, words: { by } },
})

describe('the thread behind a number of what changed', () => {
  it.each<[string, Break, ReturnType<typeof wayTo>]>([
    [
      'those who did the first step, there, since then',
      STEP,
      { days: DAYS, filters: { platform: 'Android' }, thread: [{ did: 'Opened checkout' }] },
    ],
    [
      'those who are more, when they explain it',
      { ...STEP, ...EVERYBODY },
      { days: DAYS, filters: { channel: 'Ads' }, thread: [{ did: 'Opened checkout' }] },
    ],
    [
      'the new people of this place',
      { ...RETURN, ...EVERYBODY },
      { days: DAYS, filters: {}, thread: [newFrom('channel', 'Ads')] },
    ],
    [
      'the new people who had both',
      { ...RETURN, group: { platform: 'Android', app_version: '5.2' } },
      {
        ...{ days: DAYS, filters: {} },
        thread: [newFrom('platform', 'Android'), newFrom('app_version', '5.2')],
      },
    ],
    [
      'those who left',
      LEAVING,
      {
        days: { from: '2026-10-18', to: '2026-12-26' },
        filters: {},
        thread: [
          { from: '2026-10-18', to: '2026-11-14' },
          { is: 'plan', value: 'Team' },
          { from: '2026-12-13', to: '2026-12-26', not: true },
        ],
      },
    ],
    ['nobody, when it counts people each week', STOPPED, null],
    ['nor for all the new people', { ...RETURN, group: {}, elsewhere: null }, null],
  ])('goes to %s', (_, one, way) => {
    expect(wayTo(one)).toEqual(way)
  })

  it('does not cut a value in two, where a condition would', () => {
    const { filters, thread } = wayTo({ ...STEP, group: cut })!
    expect(filters).toEqual({ country: 'FR' })
    expect(thread).toEqual([
      { did: 'Opened checkout' },
      { is: 'platform', value: 'Android | Google Play', event: 'Opened checkout' },
    ])
  })
})

describe('the question after what changed', () => {
  it.each<[string, Break, ReturnType<typeof nextOf>]>([
    [
      'the funnel, where they are next to the others',
      STEP,
      {
        label: 'See how many people stop, by platform',
        way: {
          ...{ path: '/funnel', days: DAYS, filters: {} },
          words: { ...FUNNEL, by: 'platform', group: 'Android' },
        },
      },
    ],
    [
      // The others are on Android too: all those who have 5.2 may be.
      'the funnel, for the last thing that tells them apart',
      { ...STEP, group: { platform: 'Android', app_version: '5.2' } },
      {
        label: 'See how many people stop, by app version',
        way: {
          ...{ path: '/funnel', days: DAYS, filters: { platform: 'Android' } },
          words: { ...FUNNEL, by: 'app_version', group: '5.2' },
        },
      },
    ],
    [
      'the funnel, next to those who explain it',
      { ...STEP, ...EVERYBODY },
      {
        label: 'See how many people stop, by channel',
        way: {
          ...{ path: '/funnel', days: DAYS, filters: {} },
          words: { ...FUNNEL, by: 'channel', group: 'Ads' },
        },
      },
    ],
    [
      'the funnel of everybody',
      { ...STEP, group: {}, elsewhere: null },
      {
        label: 'See how many people stop there',
        way: { path: '/funnel', days: DAYS, filters: {}, words: FUNNEL },
      },
    ],
    ['those who left', LEAVING, { label: 'Follow these people', way: wayTo(LEAVING)! }],
    [
      'the new people who explain it',
      { ...RETURN, ...EVERYBODY },
      { label: 'Follow those from Ads', way: wayTo({ ...RETURN, ...EVERYBODY })! },
    ],
    [
      'the cohorts, for all the new people',
      { ...RETURN, group: {}, elsewhere: null },
      {
        label: 'See when they stop coming back',
        way: { path: '/retention', words: {}, days: SEEN, filters: {}, unit: 'week' },
      },
    ],
    [
      'the places where people come from, week after week',
      STOPPED,
      {
        label: 'See where people come from',
        way: {
          ...{ path: '/trends', words: { by: 'channel', measure: 'unique_users' } },
          ...{ days: SEEN, filters: {}, unit: 'week' },
        },
      },
    ],
  ])('is %s', (_, one, next) => {
    expect(nextOf(one, about)).toEqual(next)
  })

  it('does not cut a value in two either', () => {
    expect(nextOf({ ...STEP, group: cut }, about).way).toMatchObject({
      words: { by: 'platform', group: 'Android | Google Play' },
      filters: { country: 'FR' },
    })
  })
})
