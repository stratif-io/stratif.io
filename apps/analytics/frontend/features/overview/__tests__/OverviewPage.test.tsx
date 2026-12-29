import { hold } from '@stratif-io/design-system/test/hold'
import { withBox } from '@stratif-io/design-system/test/box'
import { focusManager } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastScope } from '@/features/question/hooks/useScope'
import { useAppStore } from '@/stores'
import { ANALYSES, iconsIn, openPage, type Answer } from '@/test/app'
import type { Break, Found, Stitch, Story, StoryMoment } from '@/types'
import { OverviewPage } from '../OverviewPage'

const AUTUMN = '/dashboard?from=2026-09-14&to=2026-12-13&per=week'
const SCOPE = { conn: 'one', from: '2026-09-14', to: '2026-12-13', per: 'week' }
const FIGURES: Record<string, [now: number, before: number]> = {
  unique_users: [7520, 5059],
  total_events: [308_677, 197_653],
  total_sessions: [56_817, 36_952],
  avg_session_duration_sec: [287.4, 280.78],
  dau_mau_ratio: [0.1341, 0.1201],
  power_users: [4038, 2524],
  churned_users: [2690, 2026],
}
const LATE_OCTOBER = { from: '2026-10-19', to: '2026-10-25' }
const STORY: Story = {
  unit: 'week',
  days: { from: '2026-09-14', to: '2026-12-13' },
  people: 7520,
  moments: [
    {
      kind: 'rise',
      ...LATE_OCTOBER,
      until: null,
      people: 900,
      before: { from: '2026-10-12', to: '2026-10-18', people: 600 },
      day: { from: '2026-10-22', to: '2026-10-22', people: 400, is_record: true },
    },
    { kind: 'steady', from: '2026-10-26', to: '2026-12-13', each: 950, people: 4100 },
  ],
  change: {
    event: 'Exported a file',
    from: '2026-11-02',
    to: '2026-12-13',
    is_new: true,
    by_others: false,
    people: 760,
    of: 3800,
    before: { people: 0, of: 4400 },
  },
  sql: ['SELECT moments', 'SELECT habits'],
}
/** Everybody, by country then by device: they are the same people. */
const ENGAGEMENT: Record<string, object> = {
  country: {
    title: '60% of people with country FR did more than one thing, against 40% of the others',
    rows: [
      ['FR', 5000, 2000, 2200, 800, 0.6, 0.16],
      [null, 2520, 1512, 908, 100, 0.4, 0.04],
    ],
  },
  device_type: {
    title: 'People do about as much whatever their device type',
    rows: [
      ['laptop', 6000, 2802, 2480, 718, 0.53, 0.12],
      ['3 others', 1520, 710, 628, 182, 0.53, 0.12],
    ],
    has_rest: true,
  },
  plan: {
    title: 'Everybody has the same plan: Free',
    rows: [['Free', 7520, 3512, 3108, 900, 0.53, 0.12]],
  },
}
ENGAGEMENT.event_name = { ...ENGAGEMENT.plan, title: 'Everybody has the same first event: Free' }
const engagement = (asked: URLSearchParams) => ({
  detail: '',
  columns: [
    { name: asked.get('by'), kind: 'text' },
    { name: 'People', kind: 'number' },
    { name: 'Did a single thing', kind: 'number' },
    { name: 'Did more on one day', kind: 'number' },
    { name: 'Came back on another day', kind: 'number' },
    { name: 'Share who did more than one thing', kind: 'percent' },
    { name: 'Share who came back', kind: 'percent' },
  ],
  // In a test, the page is still there after a click that leads to another one.
  ...(ENGAGEMENT[asked.get('by')!] ?? ENGAGEMENT.plan),
})
/** What the search answers. A function that is written once is known from the top. */
function found(...breaks: Break[]): Found {
  return { breaks, better: null }
}
const SERVER: Record<string, Answer> = {
  '/api/story': STORY,
  '/api/breaks': found(),
  '/api/mission-control/metric': (asked) => {
    const [current, previous] = FIGURES[asked.get('metric')!]
    return { current, previous, sql: ['SELECT COUNT(DISTINCT user_id) FROM events', 'SELECT 2'] }
  },
  '/api/mission-control/trend': { data: [{ date: '2026-12-07', value: 2669 }], sql: 'SELECT 3' },
  '/api/analyses/sources': {
    title: '80% of new people come from FR',
    detail: '',
    columns: [
      { name: 'country', kind: 'text' },
      { name: 'New people', kind: 'number' },
    ],
    rows: [
      ['FR', 80],
      [null, 20],
    ],
  },
  '/api/analyses/engagement': engagement,
  '/api/path-funnel': {
    data: [
      { step: 1, event: 'Signed up', users: 100, occurrences: 100 },
      { step: 2, event: 'Opened project', users: 80, occurrences: 90 },
      { step: 3, event: 'Created project', users: 20, occurrences: 25 },
      { step: 4, event: 'Upgraded plan', users: 10, occurrences: 10 },
    ],
  },
  '/api/retention': {
    data: ['2026-11-16', '2026-11-09', '2026-11-02'].map((cohort_date) => ({
      cohort_date,
      cohort_size: 100,
      people_series: [100, 60, 45],
    })),
  },
}
const page = (address = AUTUMN, answers: Record<string, Answer> = {}) =>
  openPage(<OverviewPage />, address, { ...SERVER, ...answers })
const tabs = async () => {
  await screen.findByRole('tab', { name: /7,520/ })
  return screen.getAllByRole('tab').map(({ textContent }) => textContent)
}
const door = (name: string | RegExp) => screen.findByRole('link', { name })

afterEach(() => vi.useRealTimers())

describe('Overview', () => {
  it('asks what happened, and answers', async () => {
    page()
    expect(
      await screen.findByRole('heading', {
        name: '7,520 people, 49% more than in the 13 weeks before',
      })
    ).toBeVisible()
    expect(document.querySelector('p')!.textContent).toBe(
      'What happened each week between Sep 14 and Dec 13, in all countries, on all devices? '
    )
    expect(
      await screen.findByText('308,677 events in 56,817 visits of 4m 47s on average.')
    ).toBeVisible()
  })

  it('gives five numbers, with their change', async () => {
    page()
    expect(await tabs()).toEqual([
      'People7,520+49%',
      'Events308,677+56%',
      'Visits56,817+54%',
      'Time per visit4m 47s+2%',
      'DAU / MAU13.4%+1.4 points',
    ])
  })

  it('gives no number when it would need a period, and has none', async () => {
    page('/dashboard?period=all&per=month', {
      '/api/mission-control/metric': (asked) => {
        const metric = asked.get('metric')!
        const [current] = metric === 'dau_mau_ratio' ? [null] : FIGURES[metric]
        return { current, previous: null, sql: '' }
      },
    })
    expect((await tabs()).slice(3)).toEqual(['Time per visit4m 47s', 'DAU / MAU–'])
  })

  it('answers for a connection that has no settings yet', async () => {
    page(AUTUMN, { '/api/connections/one/schema': () => null })
    expect(await tabs()).toHaveLength(5)
  })

  it('draws the one that is open, against the period before', async () => {
    const { user, words, asked } = page()
    await user.click(await screen.findByRole('tab', { name: /Visits/ }))
    expect(words().measure).toBe('total_sessions')
    expect(await screen.findByRole('group', { name: /^Visits per week/ })).toBeVisible()
    await waitFor(() =>
      expect(asked('/api/mission-control/trend').slice(0, 2)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ metric: 'total_sessions', start_date: '2026-09-14' }),
          expect.objectContaining({ metric: 'total_sessions', start_date: '2026-06-15' }),
        ])
      )
    )
  })

  it('says what each point counts, when it is not what the tab says', async () => {
    page(`${AUTUMN}&measure=churned_users`)
    expect(await screen.findByText('Here in the week before, and not in this one.')).toBeVisible()
  })

  it.each([
    [
      'from=2026-12-13&to=2026-12-13&per=hour&measure=dau_mau_ratio',
      'days',
      'Choose a longer period',
    ],
    [
      'from=2026-12-07&to=2026-12-13&per=day&measure=power_users',
      'weeks',
      'Choose a longer period',
    ],
    ['from=2026-09-14&to=2026-12-13&per=day&measure=power_users', 'weeks', 'Ask for each week'],
    [
      'from=2026-07-03&to=2026-08-30&per=month&measure=churned_users',
      'months',
      'Ask for each week',
    ],
  ])('says what a number needs to move: %s', async (address, units, advice) => {
    page(`/dashboard?${address}`)
    const text = `This number is counted over whole ${units}. ${advice} to see it move.`
    expect(await screen.findByText(text)).toBeVisible()
  })

  describe('when an answer takes longer than the connection allows', () => {
    const LATE = {
      '/api/connections/one/schema': { query_timeout_seconds: 0.05 },
      '/api/mission-control/trend': () => new Promise<never>(() => {}),
    }

    it('stops waiting', async () => {
      page(AUTUMN, { ...LATE, '/api/connections/one/test': { ok: true } })
      expect(await screen.findByText(/^No answer came in 0.05 seconds/)).toHaveTextContent(
        'A shorter period, or fewer conditions, will be faster.'
      )
      expect(await tabs()).toHaveLength(5)
    })

    it('does not blame the question when the warehouse is not there', async () => {
      const refuse = () => {
        throw new Error('timeout expired')
      }
      page(AUTUMN, { ...LATE, '/api/connections/one/test': refuse })
      expect(
        await screen.findByRole('heading', { name: 'Your warehouse does not answer' })
      ).toBeVisible()
      expect(screen.getByText('timeout expired')).toBeVisible()
      expect(screen.queryByText(/shorter period/)).not.toBeInTheDocument()
    })
  })

  it('says that a warehouse of Databricks can have been asleep', async () => {
    page(AUTUMN, {
      '/api/connections': [{ id: 'one', name: 'Lakehouse', db_type: 'databricks' }],
      '/api/connections/one/schema': { query_timeout_seconds: 0.05 },
      '/api/mission-control/trend': () => new Promise(() => {}),
    })
    expect(await screen.findByText(/asleep, it can need a few minutes to start/)).toBeVisible()
  })

  describe('with weeks that are held under the pointer', () => {
    withBox(900, 300)
    // Thirteen points, 60 pixels apart, once the names of the lines have their room.
    const LAST = 772
    const curveOf = async (name: RegExp) => {
      await screen.findByText(/^the 13 \w+ before$/)
      return screen.getByRole('group', { name }).querySelector('svg')!
    }

    it('looks at them only, and compares them with those before', async () => {
      const { words, asked } = page(`${AUTUMN}&f_country=FR`)
      hold(await curveOf(/^People per week/), LAST, LAST - 2 * 60)()
      expect(words()).toEqual({
        ...{ conn: 'one', from: '2026-11-23', to: '2026-12-13', per: 'day' },
        f_country: 'FR',
      })
      await waitFor(() =>
        expect(asked('/api/mission-control/metric')[0]).toMatchObject({ start_date: '2026-11-23' })
      )
    })

    it.each([
      ['unique_users', /^People per day/, 'hour'],
      ['dau_mau_ratio', /per day/, 'day'],
    ])('sees two days by the hour when the number has hours: %s', async (measure, name, per) => {
      const { words } = page(`/dashboard?from=2026-12-01&to=2026-12-13&per=day&measure=${measure}`)
      hold(await curveOf(name), LAST, LAST - 60)()
      expect(words()).toMatchObject({ from: '2026-12-12', to: '2026-12-13', per })
    })
  })

  describe('when something goes wrong', () => {
    const LEAVING: Break = {
      kind: 'people',
      group: { plan: 'Team' },
      from: '2026-11-15',
      to: '2026-12-12',
      came: { from: '2026-10-18', to: '2026-11-14' },
      away: { from: '2026-11-29', to: '2026-12-12' },
      people: 300,
      gone: 260,
      elsewhere: 0.11,
      weeks: [
        { from: '2026-11-08', people: 280 },
        { from: '2026-11-15', people: 90 },
      ],
      sql: 'SELECT leaving',
    }
    const STEP: Break = {
      kind: 'step',
      start: 'Opened checkout',
      end: 'Paid',
      group: { country: 'FR' },
      from: '2026-11-16',
      to: '2026-12-12',
      people: 1300,
      share: 0.42,
      elsewhere: 0.9,
      before: 0.94,
      weeks: [
        { from: '2026-11-08', share: 0.94, elsewhere: 0.9 },
        { from: '2026-11-15', share: 0.42, elsewhere: 0.9 },
      ],
      sql: 'SELECT step',
    }
    const BROKEN = { '/api/breaks': found(STEP, LEAVING) }
    const USUAL = '7,520 people, 49% more than in the 13 weeks before'
    const LED = 'In France, “Opened checkout” led to “Paid” 42% of the time, against 90% elsewhere'
    // Or it came because the page gave up on the search.
    const SOON = { timeout: 4000 }
    const title = (name: string) => screen.findByRole('heading', { level: 1, name }, SOON)

    it('says it first, then what happened', async () => {
      page(AUTUMN, BROKEN)
      await title(
        'In France, “Opened checkout” led to “Paid” 42% of the time, against 90% elsewhere'
      )
      expect(screen.getByText(/^Between Nov 16 and Dec 12, 1,300 people did/)).toBeVisible()
      expect(
        screen.getByText(/with plan Team who came .* stopped coming, against 11% of the others/)
      ).toBeVisible()
      expect(await tabs()).toHaveLength(5)
    })

    it('leads to the people of each one', async () => {
      const { user, path, words } = page(AUTUMN, BROKEN)
      await user.click(
        await screen.findByRole('button', { name: '260 of the 300 people: follow them' })
      )
      const { thread, ...scope } = words()
      expect([path(), scope, JSON.parse(thread)]).toEqual([
        '/thread',
        { ...SCOPE, from: '2026-10-18', to: '2026-12-12' },
        [
          { from: '2026-10-18', to: '2026-11-14' },
          { is: 'plan', value: 'Team' },
          { from: '2026-11-29', to: '2026-12-12', not: true },
        ],
      ])
    })

    it('and the title to the funnel, where they are next to the others', async () => {
      const { user, path, words } = page(`${AUTUMN}&f_device_type=mobile`, BROKEN)
      await title(
        'In France, “Opened checkout” led to “Paid” 42% of the time, against 90% elsewhere'
      )
      await user.click(
        screen.getByRole('button', { name: /^See how many people stop, by country/ })
      )
      expect([path(), words()]).toEqual([
        '/funnel',
        {
          ...{ conn: 'one', from: '2026-11-16', to: '2026-12-12', per: 'day' },
          ...{ events: 'Opened checkout,Paid', by: 'country', group: 'FR' },
          f_device_type: 'mobile',
        },
      ])
    })

    it('but to the people themselves when they no longer come', async () => {
      const { user, path, words } = page(AUTUMN, { '/api/breaks': found(LEAVING) })
      await title('260 of the 300 people with plan Team stopped coming, against 11% of the others')
      await user.click(screen.getByRole('button', { name: /^Follow these people/ }))
      expect(path()).toBe('/thread')
      expect(JSON.parse(words().thread)).toHaveLength(3)
    })

    const BECAUSE = {
      ...{ group: { channel: 'Ads' }, people: 700, part: 0.6, part_before: 0.25 },
      ...{ share: 0.12, share_before: 0.12, elsewhere: 0.5 },
    }
    const RETURN: Break = {
      kind: 'return',
      group: {},
      from: '2026-10-19',
      to: '2026-12-05',
      people: 1100,
      share: 0.3,
      elsewhere: null,
      before: 0.4,
      because: BECAUSE,
      weeks: [
        { from: '2026-10-12', share: 0.4, elsewhere: null, part: 0.25 },
        { from: '2026-10-19', share: 0.3, elsewhere: null, part: 0.6 },
      ],
      sql: 'SELECT new people',
    }
    const SOURCE: Break = {
      kind: 'source',
      group: { channel: 'Ads' },
      from: '2026-11-16',
      to: '2026-12-12',
      people: 20,
      before: 250,
      also: [],
      gained: { value: 'Direct', people: 240 },
      weeks: [
        { from: '2026-09-20', people: 250, gained: 300 },
        { from: '2026-11-15', people: 20, gained: 540 },
      ],
      sql: 'SELECT places',
    }
    const BETTER = {
      ...{ ...STEP, group: {}, elsewhere: null, share: 0.6, before: 0.5 },
      ...{ start: 'Opened project', end: 'Invited teammate', sql: 'SELECT better' },
    }
    const PLACES = {
      ...{ conn: 'one', from: '2026-09-20', to: '2026-12-12', per: 'week' },
      ...{ by: 'channel', measure: 'unique_users' },
    }

    it('leads to the new people who explain that fewer come back', async () => {
      const { user, path, words } = page(AUTUMN, { '/api/breaks': found(RETURN) })
      await title('30% of new people came back within a week, against 40% before')
      await user.click(screen.getByRole('button', { name: /^Follow those with channel Ads/ }))
      const { thread, ...scope } = words()
      expect([path(), scope, JSON.parse(thread)]).toEqual([
        '/thread',
        { ...SCOPE, from: '2026-10-19', to: '2026-12-05' },
        [{ analysis: 'sources', count: 'New people', row: 'Ads', words: { by: 'channel' } }],
      ])
    })

    it('leads to all the places when people no longer come from one', async () => {
      const { user, path, words } = page(`${AUTUMN}&f_device_type=mobile`, {
        '/api/breaks': found(SOURCE),
      })
      await title('20 people a week came with channel Ads, against 250 before')
      await user.click(screen.getByRole('button', { name: /^See where people come from/ }))
      expect([path(), words()]).toEqual(['/trends', { ...PLACES, f_device_type: 'mobile' }])
    })

    it('and after its sentence, when it is not the title', async () => {
      const { user, path } = page(AUTUMN, { '/api/breaks': found(STEP, SOURCE) })
      await title(LED)
      const says = screen.getByText(/^20 people a week came with channel Ads/)
      await user.click(within(says).getByRole('button', { name: /^See where people come from/ }))
      expect(path()).toBe('/trends')
    })

    it('says last what goes better, and leads to these people', async () => {
      const { user, path, words } = page(AUTUMN, {
        '/api/breaks': { ...found(STEP), better: BETTER },
      })
      await title(LED)
      expect(screen.getByText(/60% of the time, up from 50%/)).toBeVisible()
      await user.click(screen.getByRole('button', { name: '1,300 people: follow them' }))
      expect(path()).toBe('/thread')
      expect(JSON.parse(words().thread)).toEqual([{ did: 'Opened project' }])
    })

    it('has no way to the people of everybody', async () => {
      const everybody = { ...RETURN, because: undefined }
      const { user, path } = page(AUTUMN, { '/api/breaks': found(STEP, everybody) })
      await title(LED)
      const says = screen.getByText(/1,100 people came for the first time\./)
      const buttons = within(says).getAllByRole('button')
      expect(buttons.map((button) => button.textContent)).toEqual([
        'See when they stop coming back',
      ])
      await user.click(buttons[0])
      expect(path()).toBe('/retention')
    })

    it('is not the title when it only goes better', async () => {
      const sql = { better: BETTER, breaks: [] }
      const { user } = page(AUTUMN, { '/api/breaks': sql })
      await title(USUAL)
      expect(await screen.findByText(/60% of the time, up from 50%/)).toBeVisible()
      expect(screen.getByRole('button', { name: /^Follow these people/ })).toBeVisible()
      await user.click(screen.getByRole('radio', { name: 'SQL' }))
      expect(await screen.findByText(/better/)).toBeVisible()
    })

    it('nor makes it pale while another answer comes', async () => {
      const answer: Answer = (asked) =>
        asked.get('end_date') === '2026-12-13' ? { breaks: [], better: BETTER } : NEVER()
      const { user } = page(AUTUMN, { '/api/breaks': answer })
      const good = await screen.findByText(/60% of the time, up from 50%/, {}, SOON)
      await lastThirtyDays(user)
      const now = await title('7,520 people, 49% more than in the 30 days before')
      await waitFor(() => expect(now).not.toHaveClass('opacity-40'), SOON)
      expect(good.closest('[inert]')).not.toBeNull()
    })

    describe('with its figure', () => {
      withBox(900, 150)
      const figure = (name: RegExp) => screen.findByRole('img', { name }, SOON)

      it.each<[Break, RegExp, string]>([
        [STEP, /^How often “Opened checkout” leads to “Paid” in France,/, 'elsewhereFrance'],
        [RETURN, /^How many new people come back within a week,/, 'part with channel Adseverybody'],
        [SOURCE, /^How many people come with channel Ads,/, 'Directchannel Ads'],
        // The last week of those who left: it is the last point too.
        [LEAVING, /^How many of them came,/, '90'],
      ])('has a name at the end of each line: $0.kind', async (one, name, ends) => {
        page(AUTUMN, { '/api/breaks': found(one) })
        // After the day when it turned.
        expect((await figure(name)).textContent).toMatch(new RegExp(`\\d${ends}$`))
      })

      it('is red, but for what goes better', async () => {
        page(AUTUMN, { '/api/breaks': { ...found(STEP), better: BETTER } })
        const red = async (name: RegExp) => (await figure(name)).querySelector('.stroke-hot')
        expect(await red(/^How often “Opened checkout”/)).not.toBeNull()
        expect(await red(/^How often “Opened project”/)).toBeNull()
      })
    })

    it('has the SQL that found it, after the one of the page', async () => {
      page(`${AUTUMN}&view=sql`, BROKEN)
      const sql = (await screen.findByText(/leaving/)).closest('pre')!.textContent!
      expect(sql.indexOf('habits')).toBeGreaterThan(-1)
      expect(sql.indexOf('leaving')).toBeGreaterThan(sql.indexOf('habits'))
    })

    /** As if five seconds had gone by. */
    const stopWaiting = (later: { mock: { calls: unknown[][] } }) =>
      act(() => (later.mock.calls.filter(([, ms]) => ms === 5000).at(-1)![0] as () => void)())
    const lastThirtyDays = async (user: ReturnType<typeof page>['user']) => {
      await user.click(screen.getByRole('button', { name: /^Period/ }))
      await user.click(screen.getByRole('button', { name: 'Last 30 days' }))
    }

    const NEVER = () => new Promise<never>(() => {})
    const title1 = () => screen.getByRole('heading', { level: 1 })

    it('lets the numbers come first: the warehouse can have a single question at a time', async () => {
      let answer = (_: object) => {}
      const slow = () => new Promise<object>((resolve) => (answer = resolve))
      const { asked } = page(AUTUMN, {
        ...BROKEN,
        '/api/mission-control/metric': (asked) =>
          asked.get('metric') === 'unique_users' ? slow() : { current: 1, previous: 1, sql: [] },
      })
      await waitFor(() => expect(asked('/api/mission-control/metric')).toHaveLength(5))
      expect(asked('/api/breaks')).toEqual([])
      answer({ current: 7520, previous: 5059, sql: [] })
      expect(await title(LED)).toBeVisible()
    })

    it('and those of other days before their search', async () => {
      const numbers = { current: 7520, previous: 5059, sql: [] }
      const waiting: (() => void)[] = []
      const { user, asked } = page(AUTUMN, {
        ...BROKEN,
        '/api/mission-control/metric': (asked) =>
          asked.get('end_date')?.startsWith('2026-12-13')
            ? numbers
            : new Promise<object>((resolve) => waiting.push(() => resolve(numbers))),
      })
      await title(LED)
      await lastThirtyDays(user)
      await waitFor(() => expect(waiting).toHaveLength(5))
      expect(asked('/api/breaks')).toHaveLength(1)
      waiting.forEach((answer) => answer())
      await waitFor(() => expect(asked('/api/breaks')).toHaveLength(2))
    })

    it('asks for the bottom of the page after its first number', async () => {
      const numbers = { current: 7520, previous: 5059, sql: [] }
      const waiting: (() => void)[] = []
      const { asked, user } = page(AUTUMN, {
        '/api/mission-control/metric': (asked) =>
          asked.get('end_date')?.startsWith('2026-12-13')
            ? numbers
            : new Promise<object>((resolve) => waiting.push(() => resolve(numbers))),
      })
      await door(/^Retention 60%/)
      const [before] = asked('/api/retention')
      await lastThirtyDays(user)
      await waitFor(() => expect(waiting).toHaveLength(5))
      expect(asked('/api/retention')[0]).toEqual(before)
      waiting.forEach((answer) => answer())
      await waitFor(() => expect(asked('/api/retention')[0]).not.toEqual(before))
    })

    it('says it once, with the names that people know', async () => {
      let answer = (_: object) => {}
      const slow = () => new Promise<object>((resolve) => (answer = resolve))
      const { asked } = page(AUTUMN, { ...BROKEN, '/api/pivot/options': slow })
      await tabs()
      await waitFor(() => expect(asked('/api/breaks')).toHaveLength(1))
      expect(title1()).toHaveTextContent('Asking your warehouse')
      answer({
        dimensions: [{ value: 'country', label: 'Country' }],
        measures: [],
        numeric_dimensions: [],
      })
      expect(await title(LED)).toBeVisible()
    })

    it('does not wait for names that nobody can give', async () => {
      page(AUTUMN, {
        ...BROKEN,
        '/api/pivot/options': () => Promise.reject(new Error('Too slow')),
      })
      expect(await title(LED.replace('In', 'With country'))).toBeVisible()
    })

    it('does not make the title wait for more than a few seconds', async () => {
      let answer = (_: object) => {}
      const slow = () => new Promise<object>((resolve) => (answer = resolve))
      const later = vi.spyOn(globalThis, 'setTimeout')
      page(AUTUMN, { '/api/breaks': slow })
      await tabs()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Asking your warehouse')
      stopWaiting(later)
      expect(await title(USUAL)).toBeVisible()
      answer(found(LEAVING))
      await title('260 of the 300 people with plan Team stopped coming, against 11% of the others')
    })

    it('says nothing of the question before for more than a few seconds', async () => {
      const later = vi.spyOn(globalThis, 'setTimeout')
      const answer: Answer = (asked) =>
        asked.get('end_date') === '2026-12-13' ? found(STEP, LEAVING) : new Promise(() => {})
      const { user } = page(AUTUMN, { '/api/breaks': answer })
      expect(await title(LED)).not.toHaveClass('opacity-40')
      await lastThirtyDays(user)
      expect(screen.getByRole('heading', { level: 1 })).toHaveClass('opacity-40')
      // These are other people now, for the keyboard too.
      expect(screen.queryByRole('button', { name: /^Follow these people/ })).toBeNull()
      const old = screen.getByRole('button', { name: /^260 of the 300/ })
      expect(old.closest('[inert]')).not.toBeNull()
      stopWaiting(later)
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^7,520 people/)
      expect(screen.getByRole('heading', { level: 1 })).not.toHaveClass('opacity-40')
      expect(screen.getByRole('button', { name: /^Follow these people/ })).toBeVisible()
      // Its place closes slowly: nobody goes there meanwhile.
      expect(screen.queryByRole('button', { name: /^260 of the 300/ })).toBeNull()
      expect(old.closest('[inert]')).not.toBeNull()
    })

    it('does not keep the title pale when there was nothing to say', async () => {
      const answer: Answer = (asked) =>
        asked.get('end_date') === '2026-12-13' ? found() : new Promise(() => {})
      const { user } = page(AUTUMN, { '/api/breaks': answer })
      await title(USUAL)
      await lastThirtyDays(user)
      const now = await title('7,520 people, 49% more than in the 30 days before')
      await waitFor(() => expect(now).not.toHaveClass('opacity-40'), SOON)
    })

    it('keeps the words of what is pale', async () => {
      // On a page that ends today, it "leads" there.
      const answer: Answer = (asked) =>
        asked.get('end_date') === '2026-12-13' ? found({ ...STEP, to: '2026-12-22' }) : NEVER()
      const { user } = page(AUTUMN, { '/api/breaks': answer })
      await title(LED)
      await lastThirtyDays(user)
      expect(title1()).toHaveClass('opacity-40')
      expect(title1()).toHaveTextContent(LED)
    })

    it('does not come back once it is gone', async () => {
      let answer = () => Promise.reject<object>(new Error('Too many queries'))
      const { user } = page(AUTUMN, {
        '/api/breaks': (asked) =>
          asked.get('end_date') === '2026-12-13' ? BROKEN['/api/breaks'] : answer(),
      })
      await title(LED)
      await lastThirtyDays(user)
      const now = '7,520 people, 49% more than in the 30 days before'
      await title(now)
      answer = NEVER
      await user.click(await screen.findByRole('button', { name: 'Try again' }))
      expect(title1()).toHaveTextContent(now)
      expect(title1()).not.toHaveClass('opacity-40')
      expect(screen.queryByRole('button', { name: /^260 of the 300/ })).toBeNull()
    })

    it('does not take back a title that is known, to look again', async () => {
      let answer = () => Promise.reject<object>(new Error('Too many queries'))
      const { user } = page(AUTUMN, { '/api/breaks': () => answer() })
      await title(USUAL)
      answer = NEVER
      await user.click(screen.getByRole('button', { name: 'Try again' }))
      expect(title1()).toHaveTextContent(USUAL)
    })

    it('has something to say, or cannot say, never both', async () => {
      let answer = () => Promise.resolve<object>(BROKEN['/api/breaks'])
      page(AUTUMN, { '/api/breaks': () => answer() })
      await title(LED)
      answer = () => Promise.reject(new Error('Too many queries'))
      act(() => {
        focusManager.setFocused(false)
        focusManager.setFocused(true)
      })
      await act(() => new Promise((then) => setTimeout(then, 50)))
      expect(title1()).toHaveTextContent(LED)
      expect(screen.queryByText(/could not look/)).toBeNull()
      focusManager.setFocused(undefined)
    })

    it('does not keep pale the title of days when nothing happened', async () => {
      const { user } = page(AUTUMN, {
        '/api/breaks': (asked) =>
          asked.get('end_date') === '2026-12-13' ? BROKEN['/api/breaks'] : NEVER(),
        '/api/mission-control/metric': (asked) =>
          asked.get('end_date')?.startsWith('2026-12-13')
            ? { current: 7520, previous: 5059, sql: [] }
            : { current: 0, previous: 5059, sql: [] },
      })
      await title(LED)
      await lastThirtyDays(user)
      const nothing = await screen.findByRole('heading', { level: 1, name: /^Nothing/ })
      await waitFor(() => expect(nothing).not.toHaveClass('opacity-40'), SOON)
    })

    it('gives up on a question that nobody asks any more', async () => {
      useAppStore.setState({ queryLog: [] })
      const { user } = page(AUTUMN, { '/api/breaks': () => new Promise(() => {}) })
      await tabs()
      await lastThirtyDays(user)
      const searches = () =>
        useAppStore
          .getState()
          .queryLog.filter(({ cardName }) => cardName === 'What goes wrong')
          .map(({ status }) => status)
      await waitFor(() => expect(searches()).toEqual(['running', 'stopped']))
    })

    it('says that nobody can say, and looks again', async () => {
      let isUp = false
      const answer = () => (isUp ? found(LEAVING) : Promise.reject(new Error('Too many queries')))
      const { user } = page(AUTUMN, { '/api/breaks': answer })
      expect(await title(USUAL)).toBeVisible()
      expect(screen.getByText(/could not look for what goes wrong/)).toBeVisible()
      isUp = true
      await user.click(screen.getByRole('button', { name: 'Try again' }))
      await title('260 of the 300 people with plan Team stopped coming, against 11% of the others')
      expect(screen.queryByText(/could not look/)).toBeNull()
    })

    it('only depends on the last day of the period', async () => {
      const { user, asked, words } = page(`${AUTUMN}&f_device_type=mobile`, BROKEN)
      await title(LED)
      await user.click(screen.getByRole('button', { name: /^Period/ }))
      fireEvent.change(screen.getByLabelText('First day'), { target: { value: '2026-12-01' } })
      await user.click(screen.getByRole('button', { name: 'Show these days' }))
      expect(words()).toMatchObject({ from: '2026-12-01', to: '2026-12-13' })
      expect(await title(LED)).toBeVisible()
      const searches = asked('/api/breaks').map((words) => JSON.stringify(words))
      expect(new Set(searches).size).toBe(1)
      expect(asked('/api/breaks')[0]).toEqual({
        ...{ connection_id: 'one', end_date: '2026-12-13' },
        filters: '{"device_type":"mobile"}',
      })
    })

    it('looks for nothing about people who were picked', async () => {
      const who = JSON.stringify([{ thread: [{ did: 'Paid' }] }])
      const { asked } = page(`${AUTUMN}&who=${encodeURIComponent(who)}`, BROKEN)
      expect(await title(USUAL)).toBeVisible()
      expect(asked('/api/breaks')).toEqual([])
    })

    it('looks for nothing when the page is about a single event', async () => {
      const { asked } = page(`${AUTUMN}&f_event_name=Paid`, BROKEN)
      expect(await title(USUAL)).toBeVisible()
      expect(asked('/api/breaks')).toEqual([])
    })
  })

  it('goes from one to the other with the arrows', async () => {
    const { user, words } = page()
    ;(await screen.findByRole('tab', { name: /People/ })).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: /Events/ })).toHaveFocus()
    expect(words().measure).toBe('total_events')
  })

  it('compares nothing when the warehouse does not go back that far', async () => {
    page(AUTUMN, {
      '/api/pivot?date': { data: [{ date: '2026-09-01', count_events: 10 }] },
    })
    expect(await screen.findByText(/There is no earlier period to compare with/)).toBeVisible()
    expect((await tabs())[0]).toBe('People7,520')
  })

  describe('about people who were followed for what they did in these days', () => {
    const about = (...thread: Stitch[]) => {
      const people = [{ from: '2026-09-14', to: '2026-12-13', thread }]
      return `${AUTUMN}&who=${encodeURIComponent(JSON.stringify(people))}`
    }
    // 97 people paid, and 143 before them. Of the 97, only 32 were already there.
    const PAID: Record<string, Answer> = {
      '/api/mission-control/metric': (asked) =>
        asked.get('start_date') === '2026-06-15'
          ? { current: 143, previous: 90, sql: [] }
          : { current: 97, previous: 32, sql: [] },
    }

    it('compares them with those who did the same before', async () => {
      const { asked } = page(about({ did: 'Paid' }), PAID)
      expect(
        await screen.findByRole('heading', {
          name: '97 people, 32% fewer than in the 13 weeks before',
        })
      ).toBeVisible()
      const before = asked('/api/mission-control/metric').find(
        ({ start_date }) => start_date === '2026-06-15'
      )
      expect(JSON.parse(before!.people)).toEqual([
        { from: '2026-06-15', to: '2026-09-13', thread: [{ did: 'Paid' }] },
      ])
    })

    it('compares them with nobody when only some of these days chose them', async () => {
      page(about({ from: '2026-12-07', to: '2026-12-13' }), PAID)
      expect(await screen.findByRole('heading', { name: '97 people' })).toBeVisible()
      expect(screen.getByRole('tab', { name: /People/ })).toHaveTextContent('People97')
      expect(screen.queryByText(/There is no earlier period/)).not.toBeInTheDocument()
    })
  })

  it('shows the measures somebody picked, and remembers them', async () => {
    const { user, close } = page()
    await user.click(await screen.findByRole('button', { name: 'Measures' }))
    const choice = within(await screen.findByRole('dialog', { name: 'Measures' }))
    expect(choice.getAllByRole('checkbox')).toHaveLength(14)
    await user.click(choice.getByRole('checkbox', { name: /Power users/ }))
    await user.click(choice.getByRole('checkbox', { name: /Everything they did/ }))
    const picked = ['People', 'Visits', 'Time per visit', 'Power users', 'DAU / MAU']
    const names = () =>
      screen.getAllByRole('tab', { hidden: true }).map((tab) => tab.firstChild?.textContent)
    expect(names()).toEqual(picked)
    close()
    page()
    await tabs()
    expect(names()).toEqual(picked)
  })

  it('does not take the old list of seven for a choice', async () => {
    localStorage.setItem(
      'stratifio_pinned_metrics_one',
      JSON.stringify([
        'total_events',
        'unique_users',
        'total_sessions',
        'avg_session_duration_sec',
        'new_users',
        'returning_users',
        'dau_mau_ratio',
      ])
    )
    page()
    expect(await tabs()).toHaveLength(5)
  })

  it('answers for each section of the menu, in the same order', async () => {
    page()
    await door(/^Audience 80%/)
    await door(/^Conversion 60/)
    await door(/^Retention 60%/)
    const doors = screen.getAllByRole('link').map(({ textContent }) => textContent)
    expect(doors.slice(1)).toEqual([
      expect.stringMatching(/^Audience80% of new people come from France/),
      expect.stringMatching(/^Behavior100 people did “Signed up”/),
      expect.stringMatching(/^Conversion60 people did not go on to “Created project” by Dec 13/),
      expect.stringMatching(/^Retention60% of people come back the week after/),
    ])
  })

  it('asks who came back each week, when nobody is ever seen a month later', async () => {
    const lost = ['2026-12-01', '2026-11-01', '2026-10-01'].map((cohort_date) => ({
      cohort_date,
      cohort_size: 100,
      people_series: [100, 0],
    }))
    const { user, words } = page('/dashboard?period=all&per=month', {
      '/api/retention': (asked) =>
        asked.get('granularity') === 'month'
          ? { data: lost }
          : (SERVER['/api/retention'] as object),
    })
    await user.click(await door(/^Retention 60% of people come back the week after/))
    expect(words().per).toBe('week')
  })

  it('shows what the first places look like', async () => {
    page()
    expect(iconsIn((await door(/^Audience 80%/)).parentElement!)).toEqual(['fr'])
  })

  describe('leads to the people behind it', () => {
    const thread = (words: Record<string, string>) => JSON.parse(words.thread ?? '[]')

    it('all of them', async () => {
      const { user, path, words } = page()
      await user.click(await screen.findByRole('button', { name: /^Follow these people/ }))
      expect([path(), words()]).toEqual(['/thread', SCOPE])
    })

    it('those who did something', async () => {
      const { user, path, words } = page()
      await user.click(await screen.findByRole('button', { name: /^Signed up/ }))
      expect([path(), thread(words())]).toEqual(['/thread', [{ did: 'Signed up' }]])
    })

    it('those of a week', async () => {
      const { user, words } = page()
      const curve = await screen.findByRole('group', { name: /^People per week/ })
      act(() => curve.focus())
      await user.keyboard('{ArrowLeft}{Enter}')
      expect(thread(words())).toEqual([{ from: '2026-12-07', to: '2026-12-13' }])
    })
  })

  describe('tells the story of the period', () => {
    const thread = (words: Record<string, string>) => JSON.parse(words.thread ?? '[]')
    const chapters = async () => {
      const list = within(await screen.findByRole('list', { name: 'What happened' }))
      return list.getAllByRole('listitem').map((chapter) => chapter.textContent)
    }

    it('in chapters, then says what people do more', async () => {
      page()
      expect(await chapters()).toEqual([
        'Week of Oct 19, the rise' +
          '900 people: follow them, 50% more than in the week before. It has not gone back since. ' +
          '400 of them: follow them came on Oct 22, still the busiest day.',
        'Oct 26 to Dec 13, steady' + 'About 950 people a week. 4,100 people: follow them in all.',
      ])
      expect(
        screen.getByText(/^New since Nov 2: 20% of the people did “Exported a file”/)
      ).toBeVisible()
    })

    it('and leads to the people of each number', async () => {
      const { user, path, words } = page()
      await user.click(await screen.findByRole('button', { name: '760 people: follow them' }))
      expect([path(), thread(words())]).toEqual([
        '/thread',
        [{ from: '2026-11-02', to: '2026-12-13' }, { did: 'Exported a file' }],
      ])
    })

    it('which the curve shows, and the other way round', async () => {
      const { user } = page()
      await chapters()
      const title = screen.getByRole('heading', { name: 'Week of Oct 19, the rise' })
      expect(title).not.toHaveClass('text-data')
      await user.hover(title)
      expect(title).toHaveClass('text-data')
      await user.unhover(title)
      expect(title).not.toHaveClass('text-data')
    })

    it('the shortest one, when a point of the curve is in two of them', async () => {
      const [first, last] = [
        { from: '2026-10-05', to: '2026-10-11', people: 500 },
        { from: '2026-12-07', to: '2026-12-13', people: 1500 },
      ]
      const { user } = page(AUTUMN, {
        '/api/story': {
          ...STORY,
          moments: [
            { kind: 'climb', from: first.from, to: last.to, first, last },
            { kind: 'record', ...last, before: { ...LATE_OCTOBER, people: 900 } },
          ],
        },
      })
      await chapters()
      act(() => screen.getByRole('group', { name: /^People per week/ }).focus())
      await user.keyboard('{ArrowLeft}')
      expect(screen.getByRole('heading', { name: /the record$/ })).toHaveClass('text-data')
      expect(screen.getByRole('heading', { name: /the climb$/ })).not.toHaveClass('text-data')
    })

    it('and says what a rise has that was not there before', async () => {
      const asked: (string | null)[][] = []
      const [{ day: _, ...rise }] = STORY.moments as [Extract<StoryMoment, { day?: unknown }>]
      page(AUTUMN, {
        '/api/story': { ...STORY, moments: [rise] },
        '/api/thread': (words) => {
          asked.push(['thread', 'start_date', 'end_date'].map((word) => words.get(word)))
          const stitch = { is: 'country', value: 'IS' }
          const rows = [{ stitch, people: 300, others: 0, stands_out: true }]
          const look = { kind: 'property', property: 'country', values: 1, rows, first: true }
          return { people: 900, others: 2000, split: LATE_OCTOBER, looks: [look], sql: '' }
        },
      })
      expect(await screen.findByText(/were in Iceland: 33%, against none before\.$/)).toBeVisible()
      // A campaign lasts a few weeks: those that come next can have it too.
      expect(asked).toEqual([[JSON.stringify([LATE_OCTOBER]), '2026-09-14', '2026-10-25']])
    })

    it('asks for no story of what did not happen', async () => {
      page(AUTUMN, { '/api/story': { ...STORY, moments: [], change: null } })
      expect(await door(/^Audience 80%/)).toBeVisible()
      expect(screen.queryByRole('list', { name: 'What happened' })).toBeNull()
      expect(screen.queryByText(/^Asking your warehouse/)).toBeNull()
    })

    it('keeps the rest of the page when it cannot be told', async () => {
      page(AUTUMN, { '/api/story': () => Promise.reject(new Error('Too slow')) })
      expect(await screen.findByRole('alert')).toHaveTextContent('Too slow')
      expect(await tabs()).toHaveLength(5)
      expect(await door(/^Audience 80%/)).toBeVisible()
    })

    it('from the first event to the last one, when it has everything', async () => {
      page('/dashboard?period=all&per=month', {
        '/api/story': { ...STORY, days: { from: '2024-12-25', to: '2026-12-20' } },
      })
      expect(
        await screen.findByRole('heading', { name: '7,520 people came in two years' })
      ).toBeVisible()
    })

    it('with its queries', async () => {
      const { user } = page()
      await user.click(await screen.findByRole('radio', { name: 'SQL' }))
      expect(await screen.findByText(/habits/)).toBeVisible()
    })
  })

  it('with a condition on what they do, answers for nobody else', async () => {
    page(`${AUTUMN}&f_event_name=Upgraded plan`)
    expect(await screen.findByRole('list', { name: 'What happened' })).toBeVisible()
    expect(screen.queryAllByRole('link')).toEqual([])
  })

  describe('shows everybody, as if they were a hundred', () => {
    withBox(900, 300)
    const thread = (words: Record<string, string>) => JSON.parse(words.thread ?? '[]')
    const splits = () => screen.findByRole('radiogroup', { name: 'Everybody, or by' })
    const split = async (name: string) => within(await splits()).getByRole('radio', { name })
    const packs = () =>
      screen.getAllByRole('button', { name: / of 100 people/ }).map((pack) => pack.textContent)
    const title = 'Out of 100 people, 47 did a single thing and 12 came back on another day'
    const BY_WHAT_THEY_DID = [
      '47did a single thing',
      '41did more on one day',
      '12came back on another day',
    ]

    it('by what they did', async () => {
      const { path, user, words } = page()
      const link = await door(title)
      expect(await split('Everybody')).toBeChecked()
      expect(packs()).toEqual(BY_WHAT_THEY_DID)
      await user.click(link)
      expect([path(), words()]).toEqual(['/analysis/engagement', { ...SCOPE, by: 'country' }])
    })

    it('and those whose country is not in the list', async () => {
      const [first, others] = (ENGAGEMENT.country as { rows: unknown[][] }).rows
      const rows = [first, ['12 others', ...others.slice(1)]]
      page(AUTUMN, {
        '/api/analyses/engagement': (asked) => ({ ...engagement(asked), rows, has_rest: true }),
      })
      expect(await door(title)).toBeVisible()
      expect(packs()).toEqual(BY_WHAT_THEY_DID)
      expect(screen.queryByRole('img', { name: /^others/ })).toBeNull()
    })

    it('and does not say that nobody did what a few people did', async () => {
      page(AUTUMN, {
        '/api/analyses/engagement': (asked) => ({
          ...engagement(asked),
          rows: [['FR', 5000, 2, 4998, 0, 0.9996, 0]],
        }),
      })
      const title =
        'Out of 100 people, less than one did a single thing and none came back on another day'
      expect(await door(title)).toBeVisible()
      expect(packs()).toEqual(['<1did a single thing', '100did more on one day'])
    })

    it('then puts the same ones together another way', async () => {
      const { user, words, asked } = page()
      await user.click(await split('Country'))
      const title = '60% of people in France did more than one thing, against 40% of the others'
      expect(await door(title)).toBeVisible()
      expect(packs()).toEqual(['66France', '34no country'])
      expect(words()).toEqual({ ...SCOPE, by: 'country' })

      await user.click(await split('Device'))
      expect(await door('People do about as much whatever their device type')).toBeVisible()
      expect(packs()).toEqual(['80laptop'])
      expect(screen.getByRole('img', { name: /^others: 20 of 100 people/ })).toBeVisible()
      expect(asked('/api/analyses/engagement').map(({ by }) => by)).toEqual([
        'device_type',
        'country',
      ])

      await user.click(await split('Everybody'))
      expect(words()).toEqual(SCOPE)
    })

    it('and leaves them where they are until it knows', async () => {
      let answer = () => {}
      const { user } = page(AUTUMN, {
        '/api/analyses/engagement': (asked) =>
          asked.get('by') === 'country'
            ? engagement(asked)
            : new Promise((resolve) => (answer = () => resolve(engagement(asked)))),
      })
      await user.click(await split('Device'))
      expect(await split('Device')).toBeChecked()
      expect(packs()).toEqual(BY_WHAT_THEY_DID)
      answer()
      expect(await door('People do about as much whatever their device type')).toBeVisible()
      expect(packs()).toEqual(['80laptop'])
    })

    it.each([
      [/^did a single thing: 47 of/, [{ once: true }]],
      [
        /^did more on one day: 41 of/,
        [
          { once: true, not: true },
          { returned: true, not: true },
        ],
      ],
      [/^came back on another day: 12 of/, [{ returned: true }]],
    ])('and leads to the people of a pack: %s', async (name, stitches) => {
      const { user, words } = page()
      await user.click(await screen.findByRole('button', { name }))
      expect(thread(words())).toEqual(stitches)
    })

    it('or to those who first came from there', async () => {
      const { user, words } = page(`${AUTUMN}&by=country`)
      await user.click(await screen.findByRole('button', { name: /^France: 66 of/ }))
      expect(thread(words())).toEqual([
        { analysis: 'engagement', count: 'People', row: 'FR', words: { by: 'country' } },
      ])
    })

    it('starts with who they are, with a condition: a thread does not see all that they did', async () => {
      page(`${AUTUMN}&f_country=FR`)
      expect(await split('Country')).toBeChecked()
      expect(within(await splits()).queryByRole('radio', { name: 'Everybody' })).toBeNull()
    })

    it('by any other property, when the address has one', async () => {
      page(`${AUTUMN}&by=plan`)
      expect(await split('Plan')).toBeChecked()
      expect(await door('Everybody has the same plan: Free')).toBeVisible()
    })

    it('by what they did first, when nothing says where they come from', async () => {
      const dimensions = [{ value: 'event_name', label: 'Event Name' }]
      const { user } = page(AUTUMN, {
        '/api/pivot/options': { dimensions, measures: [], numeric_dimensions: [] },
      })
      await user.click(await split('First event'))
      expect(await door('Everybody has the same first event: Free')).toBeVisible()
    })

    describe('keeps their place', () => {
      const waiting = () => screen.queryAllByText(/^(Asking your warehouse|Computing Engagement)$/)
      const theRest = async () => {
        await screen.findByRole('list', { name: 'What happened' })
        for (const name of [/^Behavior \d/, /^Conversion 60/, /^Retention 60%/]) await door(name)
      }

      it.each([
        ['/api/analyses', 2], // with the sources
        ['/api/analyses/engagement', 1],
      ])('until %s answers', async (path, count) => {
        let answer = () => {}
        const slow = () =>
          new Promise<object>((_, stop) => (answer = () => stop(new Error('Too slow'))))
        page(AUTUMN, { [path]: slow })
        await theRest()
        expect(waiting()).toHaveLength(count)
        answer()
        await waitFor(() => expect(waiting()).toEqual([]))
      })

      it.each([
        ['nobody is known', '/api/analyses/engagement', { rows: [], sql: 'SELECT 1' }],
        ['nobody asks', '/api/analyses', ANALYSES.filter(({ id }) => id !== 'engagement')],
      ])('but not when %s', async (_, path, answer) => {
        page(AUTUMN, { [path]: answer })
        await theRest()
        await waitFor(() => expect(waiting()).toEqual([]))
        expect(screen.queryByRole('radiogroup', { name: 'Everybody, or by' })).toBeNull()
      })
    })

    it('says so when nobody can tell', async () => {
      page(AUTUMN, { '/api/analyses/engagement': () => Promise.reject(new Error('Too slow')) })
      expect(await screen.findByRole('alert')).toHaveTextContent('Too slow')
      expect(await door(/^Audience 80%/)).toBeVisible()
    })
  })

  it('leads to the page of an answer, with its question', async () => {
    const { user, path, words } = page()
    await user.click(await door(/^Audience 80%/))
    expect([path(), words()]).toEqual([
      '/analysis/sources',
      { ...SCOPE, by: 'country', event: 'Upgraded plan' },
    ])
  })

  it('keeps the words of these questions out of its own address', async () => {
    const { words } = page()
    await door(/^Audience 80%/)
    expect(words()).toEqual(SCOPE)
  })

  it('asks where people come from as its page did the last time', async () => {
    const { asked } = page()
    act(() => useAppStore.getState().remember(lastScope(), '/analysis/sources', 'by=plan'))
    await waitFor(() => expect(asked('/api/analyses/sources')[0].by).toBe('plan'))
  })

  it('says that nobody is new, instead of waiting for them', async () => {
    page(AUTUMN, { '/api/analyses/sources': { rows: [], sql: 'SELECT 4' } })
    expect(await door('Audience Nobody new came')).toBeVisible()
  })

  it.each([
    ['Audience', '/api/analyses'],
    ['Audience', '/api/analyses/sources'],
    ['Retention', '/api/retention'],
  ])('keeps the other answers when the one of %s is missing', async (section, path) => {
    page(AUTUMN, { [path]: () => Promise.reject(new Error('Too slow')) })
    expect(await door(`${section} No answer yet`)).toBeVisible()
    expect(await door(/60 people did not go on to “Created project”/)).toBeVisible()
  })

  it('does not wait for a funnel when the events are not known', async () => {
    page(AUTUMN, { '/api/pivot?event_name': () => Promise.reject(new Error('Too slow')) })
    expect(await door(/^Conversion No answer yet/)).toBeVisible()
  })

  it('shows the SQL of the number that is open', async () => {
    const { user } = page()
    await user.click(await screen.findByRole('radio', { name: 'SQL' }))
    expect(await screen.findByText(/COUNT/)).toBeVisible()
    expect(screen.getAllByRole('tab')).toHaveLength(5)
  })

  it('has a way out when nothing happened', async () => {
    page(AUTUMN, {
      '/api/mission-control/metric': { current: 0, previous: 0 },
      '/api/mission-control/trend': { data: [] },
    })
    expect(await screen.findByRole('heading', { name: 'Nothing happened here' })).toBeVisible()
    expect(screen.queryByRole('tab')).toBeNull()
  })
})
