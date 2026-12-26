import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openPage, type Answer } from '@/test/app'
import { RetentionPage } from '../RetentionPage'

const AUTUMN = '/retention?from=2026-09-14&to=2026-12-13&per=week'
const RATES = [30, 30, 30, 60, 60, 60]
const COHORTS = {
  sql: "SELECT DATE_TRUNC('week', timestamp)",
  data: RATES.map((rate, k) => ({
    cohort_date: [
      '2026-10-12',
      '2026-10-19',
      '2026-10-26',
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
    ][k],
    cohort_size: 100,
    retention_series: [100, rate, rate],
  })).reverse(),
}
const page = (address = AUTUMN, answers: Record<string, Answer> = {}) =>
  openPage(<RetentionPage />, address, { '/api/retention': COHORTS, ...answers })
const sentence = () => document.querySelector('p')!.textContent
const word = (name: string | RegExp) => screen.findByRole('button', { name })

afterEach(() => vi.useRealTimers())

describe('Retention', () => {
  it('asks who came back, and answers', async () => {
    const { asked } = page()
    expect(
      await screen.findByRole('heading', { name: 'People who arrived since Nov 2 come back more' })
    ).toBeVisible()
    expect(sentence()).toBe(
      'How many people came back each week, of those who arrived between Sep 14 and Dec 13, in all countries, on all devices? '
    )
    expect(asked('/api/retention')).toEqual([
      {
        granularity: 'week',
        start_date: '2026-09-14',
        end_date: '2026-12-13',
        connection_id: 'one',
      },
    ])
  })

  it('takes a unit that people can read', async () => {
    const { user, asked } = page('/retention?from=2026-09-14&to=2026-12-13&per=day')
    await user.click(await word('Unit: week'))
    expect(screen.getAllByRole('option').map(({ textContent }) => textContent)).toEqual([
      'week',
      'month',
    ])
    await user.click(screen.getByRole('option', { name: 'month' }))
    expect(asked('/api/retention')[0].granularity).toBe('month')
  })

  it('leads to what else changed at that time', async () => {
    const { user, path, words } = page()
    await user.click(await word('See what else changed then'))
    expect([path(), words()]).toEqual([
      '/trends',
      expect.objectContaining({
        measure: 'unique_users',
        from: '2026-10-05',
        to: '2026-11-29',
        per: 'week',
      }),
    ])
  })

  it('leads to each week when nobody is seen a month later', async () => {
    const lost = COHORTS.data.map((row) => ({ ...row, retention_series: [100, 0, 0] }))
    const { user, words } = page('/retention?period=all&per=month', {
      '/api/retention': (asked) =>
        asked.get('granularity') === 'month' ? { ...COHORTS, data: lost } : COHORTS,
    })
    await user.click(await word('Ask for each week'))
    expect(words().per).toBe('week')
    expect(
      await screen.findByRole('heading', { name: 'People who arrived since Nov 2 come back more' })
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ask for each week' })).toBeNull()
  })

  it('shows its SQL', async () => {
    const { user } = page()
    await user.click(await screen.findByRole('radio', { name: 'SQL' }))
    expect(await screen.findByText("'week'")).toBeVisible()
  })

  it('has a way out when nobody arrived', async () => {
    page(AUTUMN, { '/api/retention': { data: [] } })
    expect(await screen.findByRole('heading', { name: 'Nothing happened here' })).toBeVisible()
  })
})
