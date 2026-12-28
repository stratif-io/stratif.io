import { colourAt } from '@stratif-io/design-system'
import { hold } from '@stratif-io/design-system/test/hold'
import { withBox } from '@stratif-io/design-system/test/box'
import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { iconsIn, openPage, type Answer } from '@/test/app'
import { TrendsPage } from '../TrendsPage'

const SEPTEMBER = '/trends?from=2026-09-14&to=2026-10-11&per=week'
const WEEKS = ['2026-09-14', '2026-09-21', '2026-09-28', '2026-10-05']

/** What a warehouse with two events, or two plans, says to each question of the page. */
const pivot = (byWeek: number[][]) => (asked: URLSearchParams) => {
  const [first, second] = asked.get('row_dimensions')!.split(',')
  const split = second ?? first
  const measure = asked.get('measures')!.replace(':', '_')
  const names = split === 'plan' ? ['Team', 'Free'] : ['Completed task', 'Opened project']
  return {
    sql: `SELECT ${split}`,
    data: names.flatMap((name, k) =>
      WEEKS.map((week, i) => ({ week, [split]: name, [measure]: byWeek[k][i] }))
    ),
  }
}
const EVENTS = pivot([
  [150, 150, 150, 150],
  [100, 100, 100, 100],
])
const total = (count: number) => (asked: URLSearchParams) => ({
  data: [
    {
      [asked.get('measures')!.replace(':', '_')]:
        asked.get('start_date') === '2026-09-14' ? count : 800,
    },
  ],
})
const page = (address = SEPTEMBER, answers: Record<string, Answer> = {}) =>
  openPage(<TrendsPage />, address, {
    '/api/pivot?week,event_name': EVENTS,
    '/api/pivot?week,plan': EVENTS,
    '/api/pivot?week': pivot([[250, 250, 250, 250], []]),
    '/api/pivot?': total(1000),
    ...answers,
  })
const title = (name: string | RegExp = /./) => screen.findByRole('heading', { level: 1, name })
const sentence = () => document.querySelector('p')!.textContent
const word = (name: string | RegExp) => screen.findByRole('button', { name })
const figures = async () =>
  (await screen.findAllByRole('group', { name: /arrows read each period/ })).map(
    (figure) => figure.getAttribute('aria-label')!.split('. ')[0]
  )

/** Thirty plans, each a little smaller than the one before. */
const plans = Array.from({ length: 30 }, (_, i) => ({
  plan: `Plan ${i}`,
  count_events: 100 - i,
  avg_price: 100 - i,
}))
const THIRTY = {
  '/api/pivot?week,plan': {
    data: WEEKS.flatMap((week) => plans.map((plan) => ({ week, ...plan }))),
  },
  '/api/pivot?plan': { data: plans },
  '/api/pivot/options': {
    dimensions: [{ value: 'plan', label: 'Plan' }],
    measures: [],
    numeric_dimensions: [{ value: 'price', label: 'Price' }],
  },
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Trends', () => {
  it('asks how many events there were, and answers', async () => {
    page()
    await title('Mostly Completed task: 60% of the events')
    expect(
      await screen.findByText(/^1,000 events, 25% more than in the 4 weeks before/)
    ).toBeVisible()
    expect(sentence()).toBe(
      'How many events per week, by event, between Sep 14 and Oct 11, in all countries, on all devices? '
    )
  })

  it('asks the server for one number per week and per event', async () => {
    const { asked } = page()
    await title()
    expect(asked('/api/pivot')).toContainEqual(
      expect.objectContaining({
        row_dimensions: 'week,event_name',
        measures: 'count_events',
        start_date: '2026-09-14',
        end_date: '2026-10-11',
        connection_id: 'one',
      })
    )
  })

  it('counts people instead, and puts it in the address', async () => {
    const { user, words } = page()
    await user.click(await word('Measure: events'))
    await user.click(screen.getByRole('option', { name: /^people/ }))
    expect(words().measure).toBe('unique_users')
    expect(await screen.findByText(/^1,000 people/)).toBeVisible()
  })

  it('counts once somebody who did several things', async () => {
    page(`${SEPTEMBER}&measure=unique_users`, {
      '/api/pivot?week': pivot([[200, 200, 200, 200], []]),
      '/api/pivot?event_name': {
        data: [
          { event_name: 'Completed task', unique_users: 900 },
          { event_name: 'Opened project', unique_users: 700 },
        ],
      },
    })
    await title('Completed task comes first, done by 90% of the people')
  })

  describe('whose people can be followed', () => {
    const sized = async (address: string, answers?: Record<string, Answer>) => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
      const opened = page(address, answers)
      await title()
      return { ...opened, thread: () => JSON.parse(opened.words().thread) }
    }

    it('takes the people of a value to their thread, with the scope of the page', async () => {
      const { user, path, words, thread } = await sized(`${SEPTEMBER}&by=plan&f_country=FR`)
      await user.click(await screen.findByRole('button', { name: 'Team' }))
      expect([path(), thread()]).toEqual(['/thread', [{ is: 'plan', value: 'Team' }]])
      expect(words()).toMatchObject({ from: '2026-09-14', to: '2026-10-11', f_country: 'FR' })
    })

    it('takes those who did an event', async () => {
      const { user, thread } = await sized(SEPTEMBER)
      await user.click(await screen.findByRole('button', { name: 'Completed task' }))
      expect(thread()).toEqual([{ did: 'Completed task' }])
    })

    it('takes those of a week, with the arrows and Enter', async () => {
      const { user, thread } = await sized(`${SEPTEMBER}&by=nothing`, {
        '/api/pivot?week': { data: WEEKS.map((week) => ({ week, count_events: 250 })) },
      })
      const figure = await screen.findByRole('group', { name: /arrows read each period/ })
      act(() => figure.focus())
      await user.keyboard('{ArrowRight}{ArrowRight}{Enter}')
      expect(thread()).toEqual([{ from: '2026-09-21', to: '2026-09-27' }])
    })

    it('has nobody to follow by the hour', async () => {
      await sized('/trends?from=2026-09-14&to=2026-09-14&per=hour&by=plan', {
        '/api/pivot?hour_bucket,plan': {
          data: [{ hour_bucket: '2026-09-14T10', plan: 'Team', count_events: 12 }],
        },
      })
      expect(await screen.findByTitle('Team')).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Team' })).not.toBeInTheDocument()
    })

    it('has nobody to follow when a value is not known', async () => {
      const unknown = { data: [{ week: WEEKS[0], plan: null, count_events: 12 }] }
      await sized(`${SEPTEMBER}&by=plan`, { '/api/pivot?week,plan': unknown })
      expect(await screen.findByTitle('no plan')).toBeVisible()
      expect(screen.queryByRole('button', { name: 'no plan' })).not.toBeInTheDocument()
    })
  })

  describe('that are held under the pointer', () => {
    withBox(1000, 600)
    const release = async (address: string, answers?: Record<string, Answer>) => {
      const opened = page(address, answers)
      const [figure] = await screen.findAllByRole('group', { name: /arrows read each period/ })
      const right = 990
      hold(figure.querySelector('svg')!, right, right / 2)()
      return opened
    }

    it('are the new period, day by day, and the question stays', async () => {
      const { words } = await release(`${SEPTEMBER}&by=plan&f_country=FR`)
      expect(words()).toEqual({
        ...{ conn: 'one', from: '2026-09-21', to: '2026-10-11', per: 'day' },
        ...{ by: 'plan', f_country: 'FR' },
      })
    })

    it('are taken from any of the small curves', async () => {
      const { words } = await release(`${SEPTEMBER}&measure=avg:price`, {
        '/api/pivot?event_name': EVENTS,
      })
      expect(words()).toMatchObject({ from: '2026-09-21', to: '2026-10-11', per: 'day' })
    })
  })

  it('keeps the colours of an answer until the next one is there', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
    const { user } = page(SEPTEMBER, { '/api/pivot?week,plan': () => new Promise(() => {}) })
    await user.click(await word('Split: by event'))
    await user.click(screen.getByRole('option', { name: 'plan' }))
    const [first] = screen.getByTitle('Completed task').closest('li')!.querySelectorAll('i')
    expect(first.style.borderColor).toBe(colourAt(0))
  })

  it('shows what each property looks like', async () => {
    const { user } = page()
    await user.click(await word('Split: by event'))
    const country = screen.getByRole('option', { name: 'country' })
    expect(country.querySelector('.lucide-flag')).toBeInTheDocument()
  })

  it('counts by something else, or all together', async () => {
    const { user, words } = page()
    await user.click(await word('Split: by event'))
    await user.click(screen.getByRole('option', { name: 'plan' }))
    await title(/^Mostly Team: 60%/)
    await user.click(await word('Split: by plan'))
    await user.click(screen.getByRole('option', { name: /all together/ }))
    expect([words().by, sentence()]).toEqual([
      'nothing',
      expect.stringContaining('How many events per week, all together, between'),
    ])
  })

  it('asks for the average of a number', async () => {
    page(`${SEPTEMBER}&measure=avg:price&by=nothing`, {
      '/api/pivot?week': pivot([[42, 42, 42, 42], []]),
      '/api/pivot?': { data: [{ avg_price: 42.1 }] },
      '/api/pivot/options': {
        dimensions: [],
        measures: [],
        numeric_dimensions: [{ value: 'price', label: 'Price' }],
      },
    })
    await title(/^Average price: 42.1/)
    expect(sentence()).toContain('What is the average price per week, all together, between')
  })

  it('has the same numbers in a table, the last week first', async () => {
    page(`${SEPTEMBER}&view=table`)
    const rows = await screen.findAllByRole('row')
    const cells = (row: HTMLElement) =>
      [...within(row).queryAllByRole('columnheader'), ...within(row).queryAllByRole('cell')].map(
        (cell) => cell.textContent
      )
    expect([cells(rows[0]), rows[1].textContent]).toEqual([
      ['Week', 'All', 'Completed task', 'Opened project'],
      'Oct 5250150100',
    ])
  })

  it('has no number there for a week without anything to average', async () => {
    const prices = [40, null, 42].map((avg_price, i) => ({ week: WEEKS[i], avg_price }))
    page(`${SEPTEMBER}&measure=avg:price&by=nothing&view=table`, {
      '/api/pivot?week': { data: prices },
      '/api/pivot?': { data: [{ avg_price: 41 }] },
    })
    const [, ...rows] = await screen.findAllByRole('row')
    expect(rows.map(({ textContent }) => textContent)).toEqual([
      'Oct 5–',
      'Sep 2842',
      'Sep 21–',
      'Sep 1440',
    ])
  })

  it.each([
    ['its table', '&view=table', 'Only the top 20 are here, out of 30.'],
    ['its small curves', '&measure=avg:price', 'Only the top 12 are here, out of 30.'],
  ])('says how many values have no place in %s', async (_, view, said) => {
    page(`${SEPTEMBER}&by=plan${view}`, THIRTY)
    expect(await screen.findByText(new RegExp(`${said}$`))).toBeVisible()
  })

  it('leaves nothing out of the rings, that put the others together', async () => {
    page(`${SEPTEMBER}&by=plan`, THIRTY)
    await title(/^Plan 0 and Plan 1 are neck and neck/)
    expect(screen.queryByText(/Only the top/)).not.toBeInTheDocument()
  })

  it('says in the table that this week is not over', async () => {
    page('/trends?from=2026-11-30&to=2026-12-23&per=week&view=table', {
      '/api/pivot?week,event_name': {
        data: [{ week: '2026-12-14', event_name: 'Opened', count_events: 9 }],
      },
    })
    expect(await screen.findByRole('cell', { name: 'Dec 21 so far' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Dec 14' })).toBeInTheDocument()
  })

  it.each([
    ['its table', '&view=table', 'columnheader', /France/],
    ['its small curves', '&measure=avg:price', 'heading', /France/],
  ])('shows the flag of a country in %s', async (_, view, role, name) => {
    const data = WEEKS.map((week) => ({ week, country: 'FR', count_events: 1, avg_price: 2 }))
    const properties = [{ value: 'country', label: 'Country' }]
    const numbers = [{ value: 'price', label: 'Price' }]
    page(`${SEPTEMBER}&by=country${view}`, {
      '/api/pivot?week,country': { data },
      '/api/pivot?country': { data },
      '/api/pivot/options': { dimensions: properties, measures: [], numeric_dimensions: numbers },
    })
    expect(iconsIn(await screen.findByRole(role, { name }))).toEqual(['fr'])
  })

  const JUMP = {
    '/api/pivot?week,event_name': pivot([
      [150, 150, 250, 250],
      [100, 100, 100, 100],
    ]),
  }

  it('goes on with the week that jumped, day by day', async () => {
    const { user, words } = page(SEPTEMBER, JUMP)
    await user.click(await word('See the week of Sep 28 day by day'))
    expect(words()).toMatchObject({ from: '2026-09-28', to: '2026-10-04', per: 'day' })
  })

  it('does not go through all the weeks to come to find the next one', async () => {
    const named = vi.spyOn(Date.prototype, 'toISOString')
    page(SEPTEMBER, JUMP)
    await word('See the week of Sep 28 day by day')
    expect(named.mock.calls.length).toBeLessThan(1000)
  })

  it('draws a curve for everything, with a chain of rings per value', async () => {
    page()
    expect(await figures()).toEqual(['All events over time'])
  })

  it('draws only the curve when nothing separates them', async () => {
    page(`${SEPTEMBER}&by=nothing`)
    expect(await figures()).toEqual(['All events over time'])
  })

  it('draws a curve per value for the averages, that have no size', async () => {
    page(`${SEPTEMBER}&measure=avg:price`, { '/api/pivot?event_name': EVENTS })
    expect(await figures()).toEqual([
      'Completed task: average price',
      'Opened project: average price',
    ])
  })
})
