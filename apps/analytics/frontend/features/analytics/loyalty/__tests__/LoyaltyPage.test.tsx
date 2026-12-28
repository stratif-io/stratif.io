import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { openPage, type Answer } from '@/test/app'
import type { Loyalty } from '@/types'
import { LoyaltyPage } from '../LoyaltyPage'

const AUTUMN = '/loyalty?from=2026-09-14&to=2026-12-13'
const LOYALTY: Loyalty = {
  first: '2026-09-14',
  last: '2026-12-13',
  window: 30,
  people: 6,
  groups: [
    { days: 1, here: 1, away: 1, gone: 1 },
    { days: 2, here: 0, away: 1, gone: 1 },
    { days: 7, here: 1, away: 0, gone: 0 },
    { days: 30, here: 0, away: 0, gone: 0 },
    { days: 100, here: 0, away: 0, gone: 0 },
  ],
  crowd: [
    ['ada', [0, 7, 14, 21, 28, 35, 42, 90]],
    ['bob', [2]],
    ['cleo', [31, 79]],
    ['dan', [90]],
    ['eve', [4, 5, 40]],
    ['fay', [70]],
  ],
  sql: ['SELECT the_days', 'SELECT the_groups'],
}
const page = (address = AUTUMN, answers: Record<string, Answer> = {}) =>
  openPage(<LoyaltyPage />, address, { '/api/loyalty': LOYALTY, ...answers })
const button = (name: string) => screen.findByRole('button', { name })

describe('Loyalty', () => {
  it('asks who kept coming back, and answers', async () => {
    const { asked } = page()
    expect(
      await screen.findByRole('heading', { name: '50% of people came back on another day' })
    ).toBeVisible()
    expect(
      screen.getByText(/^3 of 6 people, and 2 of them came in the last 30 days\./)
    ).toBeVisible()
    expect(document.querySelector('p')!.textContent).toBe(
      'Who kept coming back between Sep 14 and Dec 13, in all countries, on all devices? '
    )
    expect(asked('/api/loyalty')).toEqual([
      { start_date: '2026-09-14', end_date: '2026-12-13', connection_id: 'one' },
    ])
  })

  it('says what coming back is, when a single event counts', async () => {
    page(`${AUTUMN}&f_event_name=signup`)
    expect(
      await screen.findByText(/^3 of 6 people, .* Here, to come back is to do “signup” again\./)
    ).toBeVisible()
  })

  it('leads from a number to its people', async () => {
    const { user, path, words } = page()
    await user.click(await button('2 to 6 days, gone: 1 person'))
    expect(path()).toBe('/thread')
    expect(words()).toMatchObject({ from: '2026-09-14', to: '2026-12-13' })
    expect(JSON.parse(words().thread)).toEqual([
      { returned: true },
      { days: 7, not: true },
      { from: '2026-11-14', to: '2026-12-13', not: true },
    ])
  })

  it('has every number in a table, and the query that counts them', async () => {
    const { user } = page()
    await user.click(await screen.findByRole('radio', { name: 'Table' }))
    const rows = screen.getAllByRole('row').map((row) => row.textContent)
    expect(rows).toEqual([
      'Came onPeopleHere on Dec 13AwayGone for 30 days or more',
      '1 day3111',
      '2 to 6 days2011',
      '7 to 29 days1100',
      '30 days or more0000',
    ])
    await user.click(screen.getByRole('radio', { name: 'SQL' }))
    expect(document.body).toHaveTextContent('the_groups')
  })

  it('says when nobody came', async () => {
    page(AUTUMN, { '/api/loyalty': { window: 30, people: 0, groups: [], crowd: [] } })
    expect(await screen.findByRole('heading', { name: /^Nothing/ })).toBeVisible()
  })
})
