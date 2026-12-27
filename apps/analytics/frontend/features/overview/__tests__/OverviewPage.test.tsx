import { hold } from '@stratif-io/design-system/test/hold'
import { withBox } from '@stratif-io/design-system/test/box'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastScope } from '@/features/question/hooks/useScope'
import { useAppStore } from '@/stores'
import { iconsIn, openPage, type Answer } from '@/test/app'
import type { Story, StoryMoment } from '@/types'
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
  once: 2632,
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
const SERVER: Record<string, Answer> = {
  '/api/story': STORY,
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
      const said = 'Your warehouse does not answer: timeout expired'
      expect(await screen.findByText(said)).toBeVisible()
      expect(screen.queryByText(/shorter period/)).not.toBeInTheDocument()
    })
  })

  describe('with weeks that are held under the pointer', () => {
    withBox(900, 300)

    it('looks at them only, and compares them with those before', async () => {
      const { words, asked } = page(`${AUTUMN}&f_country=FR`)
      const curve = await screen.findByRole('group', { name: /^People per week/ })
      hold(curve.querySelector('svg')!, 890, 760)()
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
      const curve = await screen.findByRole('group', { name })
      hold(curve.querySelector('svg')!, 890, 830)()
      expect(words()).toMatchObject({ from: '2026-12-12', to: '2026-12-13', per })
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
    expect(doors).toEqual([
      expect.stringMatching(/^Audience80% of new people come from France/),
      expect.stringMatching(/^Behavior100 people did “Signed up”/),
      expect.stringMatching(/^Conversion60 people stop before “Created project”/),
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

    it('in chapters, then says what people do', async () => {
      page()
      expect(await chapters()).toEqual([
        'Week of Oct 19, the rise' +
          '900 people: follow them, 50% more than in the week before. It has not gone back since. ' +
          '400 of them: follow them came on Oct 22, still the busiest day.',
        'Oct 26 to Dec 13, steady' + 'About 950 people a week. 4,100 people: follow them in all.',
      ])
      expect(screen.getByText(/^35% of the people did a single thing, then left/)).toBeVisible()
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
      page(AUTUMN, { '/api/story': { ...STORY, moments: [], change: null, once: 10 } })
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

  describe('with a condition', () => {
    const chapters = () => screen.findByRole('list', { name: 'What happened' })
    const once = () => screen.queryByText(/did a single thing/)

    it('does not say that people left, when it does not see all that they did', async () => {
      page(`${AUTUMN}&f_country=FR`)
      await chapters()
      expect(once()).toBeNull()
      expect(await door(/^Audience 80%/)).toBeVisible()
    })

    it('on what they do, answers for nobody else', async () => {
      page(`${AUTUMN}&f_event_name=Upgraded plan`)
      await chapters()
      expect(once()).toBeNull()
      expect(screen.queryAllByRole('link')).toEqual([])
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
    expect(await door(/60 people stop before/)).toBeVisible()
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
