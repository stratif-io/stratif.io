import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastScope } from '@/features/question/hooks/useScope'
import { useAppStore } from '@/stores'
import { iconsIn, openPage, type Answer } from '@/test/app'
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
const SERVER: Record<string, Answer> = {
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
      retention_series: [100, 60, 45],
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

  it('stops a query that takes longer than the connection allows', async () => {
    page(AUTUMN, {
      '/api/connections/one/schema': { query_timeout_seconds: 0.05 },
      '/api/mission-control/trend': () => new Promise(() => {}),
    })
    expect(await screen.findByText(/took more than 0.05 seconds, so it was stopped/)).toBeVisible()
    expect(await tabs()).toHaveLength(5)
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
