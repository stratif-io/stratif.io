import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openPage, type Answer } from '@/test/app'
import { PivotPage } from '../PivotPage'

const DECEMBER = '/pivot?from=2026-11-30&to=2026-12-13&per=week'
const row = (count_events: number, unique_users: number, names: object = {}) => ({
  ...names,
  count_events,
  unique_users,
})
const [NOV_30, DEC_7] = [{ week: '2026-11-30' }, { week: '2026-12-07' }]
const [FRANCE, SPAIN] = [{ country: 'FR' }, { country: 'ES' }]
const SERVER: Record<string, Answer> = {
  '/api/pivot?': { data: [row(300, 40)] },
  '/api/pivot?week': { data: [row(200, 35, NOV_30), row(100, 20, DEC_7)], sql: "SELECT 'by week'" },
  '/api/pivot?country': { data: [row(210, 30, FRANCE), row(90, 10, SPAIN)] },
  '/api/pivot?week,country': {
    data: [
      row(110, 25, { ...NOV_30, ...FRANCE }),
      row(100, 20, { ...DEC_7, ...FRANCE }),
      row(90, 10, { ...NOV_30, ...SPAIN }),
    ],
    sql: "SELECT 'by week and country'",
  },
}
const page = (address = DECEMBER, answers: Record<string, Answer> = {}) =>
  openPage(<PivotPage />, address, { ...SERVER, ...answers })
const word = (name: RegExp) => screen.findByRole('button', { name })
const table = async () => {
  await screen.findByRole('table')
  return screen
    .getAllByRole('row')
    .map((line) => [...line.children].map(({ textContent }) => textContent))
}

afterEach(() => vi.useRealTimers())

describe('Pivot', () => {
  it('asks for a table, and answers', async () => {
    page()
    expect(await screen.findByRole('heading', { name: '300 events and 40 people' })).toBeVisible()
    expect(document.querySelector('p')!.textContent).toBe(
      'How many events and people, with a row for each week and a column for each measure, between Nov 30 and Dec 13, in all countries, on all devices? '
    )
    expect(await table()).toEqual([
      ['Week', 'Events', 'People'],
      ['All', '300', '40'],
      ['Dec 7', '100', '20'],
      ['Nov 30', '200', '35'],
    ])
  })

  it('gets a column for each country', async () => {
    const { user, words } = page()
    await user.click(await word(/^Columns/))
    await user.click(await screen.findByRole('option', { name: 'country' }))
    expect(words().columns).toBe('country')
    await waitFor(async () =>
      expect(await table()).toEqual([
        ['Week', 'All', 'France', 'Spain'],
        ['Events', 'People', 'Events', 'People', 'Events', 'People'],
        ['All', '300', '40', '210', '30', '90', '10'],
        ['Dec 7', '100', '20', '100', '20', '0', '0'],
        ['Nov 30', '200', '35', '110', '25', '90', '10'],
      ])
    )
  })

  it('separates its rows by several things', async () => {
    const { user, words } = page()
    await user.click(await word(/^Rows/))
    await user.click(await screen.findByTestId('box-plan'))
    expect(words().rows).toBe('week,plan')
    expect(await word(/^Rows: week and plan/)).toBeVisible()
  })

  it('shows what each property looks like', async () => {
    const { user } = page()
    await user.click(await word(/^Rows/))
    const country = await screen.findByRole('option', { name: 'country' })
    expect(country.querySelector('.lucide-flag')).toBeInTheDocument()
  })

  it('has no row for the e-mail: it is only a condition', async () => {
    const { user } = page(DECEMBER, {
      '/api/connections/one/filters': { filter_fields: [{ ref: '$email_field', label: 'Email' }] },
      '/api/pivot?$email_field': {
        data: [{ $email_field: 'ann@example.com', count_events: 3, unique_users: 1 }],
      },
    })
    await user.click(await word(/^Rows/))
    expect(await screen.findByRole('option', { name: 'country' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'email' })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(await word(/^Email/))
    expect(await screen.findByRole('option', { name: /ann@example\.com/ })).toBeInTheDocument()
  })

  it('can do without rows', async () => {
    const { user, words } = page()
    await user.click(await word(/^Rows/))
    await user.click(await screen.findByRole('option', { name: /^everything/ }))
    expect(words().rows).toBe('')
    await waitFor(async () =>
      expect(await table()).toEqual([
        ['Events', 'People'],
        ['300', '40'],
      ])
    )
  })

  it('counts other things, and always something', async () => {
    const { user, words } = page()
    await user.click(await word(/^Measures/))
    await user.click(await screen.findByTestId('box-count_distinct:plan'))
    expect(words().measures).toBe('count_events,unique_users,count_distinct:plan')
    await user.click(screen.getByRole('option', { name: /^people/ }))
    expect(words().measures).toBe('unique_users')
    await user.click(await word(/^Measures/))
    await user.click(await screen.findByTestId('box-unique_users'))
    expect(words().measures).toBe('unique_users')
  })

  it('goes by the column somebody clicks', async () => {
    const { user, words } = page()
    const column = async () => screen.findByRole('columnheader', { name: 'Events' })
    await user.click(within(await column()).getByRole('button'))
    expect(words().sort).toBe('-count_events')
    expect(await column()).toHaveAttribute('aria-sort', 'descending')
    expect((await table()).map(([name]) => name)).toEqual(['Week', 'All', 'Nov 30', 'Dec 7'])
    await user.click(within(await column()).getByRole('button'))
    expect(words().sort).toBe('count_events')
    expect(await screen.findByText(/^The lowest week is Dec 7, with/)).toBeVisible()
  })

  it('starts over', async () => {
    const { user, words } = page(`${DECEMBER}&rows=&columns=country&measures=unique_users`)
    await user.click(await screen.findByRole('button', { name: 'Start over' }))
    expect(words()).toEqual({ conn: 'one', from: '2026-11-30', to: '2026-12-13', per: 'week' })
    expect(screen.queryByRole('button', { name: 'Start over' })).toBeNull()
  })

  it('has several pages when there are many rows', async () => {
    const people = Array.from({ length: 101 }, (_, i) => row(200 - i, 1, { user_id: `user_${i}` }))
    const { user } = page(`${DECEMBER}&rows=user_id`, { '/api/pivot?user_id': { data: people } })
    expect(await table()).toHaveLength(102)
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(await table()).toEqual([
      ['Person', 'Events', 'People'],
      ['All', '300', '40'],
      ['user_100', '100', '1'],
    ])
  })

  it('can be taken away', async () => {
    const saved: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (file: Blob) => saved.push(file) }))
    Object.assign(URL, { revokeObjectURL: () => {} })
    const { user } = page(`${DECEMBER}&columns=country`)
    await table()
    await user.click(screen.getByRole('button', { name: 'Download' }))
    await user.click(await screen.findByRole('menuitem', { name: 'CSV' }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(await saved[0].text()).toBe(
      [
        'Week,"All, events","All, people","France, events","France, people","Spain, events","Spain, people"',
        'All,300,40,210,30,90,10',
        'Dec 7,100,20,100,20,0,0',
        'Nov 30,200,35,110,25,90,10',
      ].join('\n')
    )
  })

  it('shows its query', async () => {
    const { user } = page(`${DECEMBER}&columns=country`)
    await user.click(await screen.findByRole('radio', { name: 'SQL' }))
    expect(await screen.findByText("'by week and country'")).toBeVisible()
  })
})
