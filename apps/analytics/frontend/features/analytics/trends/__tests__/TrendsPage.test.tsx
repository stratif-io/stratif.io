import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openPage, type Answer } from '@/test/app'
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
const title = () => screen.findByRole('heading', { level: 1 })
const sentence = () => document.querySelector('p')!.textContent
const word = (name: string | RegExp) => screen.findByRole('button', { name })

afterEach(() => vi.useRealTimers())

describe('Trends', () => {
  it('asks how many events there were, and answers', async () => {
    page()
    expect(await screen.findByText('Completed task makes 60% of them.')).toBeVisible()
    expect(await title()).toHaveTextContent('1,000 events, 25% more than in the 4 weeks before')
    expect(sentence()).toBe(
      'How many events per week, by event, between Sep 14 and Oct 11, in all countries, on all devices? '
    )
  })

  it('asks the server for one number per week and per event', async () => {
    const { asked } = page()
    await screen.findByText('Completed task makes 60% of them.')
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
    expect(await screen.findByRole('heading', { name: /^1,000 people/ })).toBeVisible()
  })

  it('counts by something else, or all together', async () => {
    const { user, words } = page()
    await user.click(await word('Split: by event'))
    await user.click(screen.getByRole('option', { name: 'plan' }))
    expect(await screen.findByText(/Team comes first, with 60%/)).toBeVisible()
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
    expect(await screen.findByRole('heading', { name: /^Average price: 42.1/ })).toBeVisible()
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

  it('goes on with the week that jumped, day by day', async () => {
    const { user, words } = page(SEPTEMBER, {
      '/api/pivot?week,event_name': pivot([
        [150, 150, 250, 250],
        [100, 100, 100, 100],
      ]),
    })
    await user.click(await word('See that week day by day'))
    expect(words()).toMatchObject({ from: '2026-09-28', to: '2026-10-04', per: 'day' })
  })
})
