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
    people_series: [100, rate, rate],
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

  it('says what coming back is, when a single event counts', async () => {
    page(`${AUTUMN}&f_event_name=signup`)
    expect(
      await screen.findByText(/^Two weeks later, .* Here, to come back is to do “signup” again\./)
    ).toBeVisible()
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

  it('leads to what else is new since then: who came, next to the rest of the time', async () => {
    const { user, path, words } = page()
    await user.click(await word('See what else changed then'))
    expect([path(), words()]).toEqual([
      '/thread',
      {
        ...{ conn: 'one', from: '2026-09-14', to: '2026-12-13', per: 'week' },
        thread: '[{"from":"2026-11-02","to":"2026-12-13"}]',
      },
    ])
  })

  it('until today, when the page says until when for nobody', async () => {
    const { user, words } = page('/retention?period=all&per=week')
    await user.click(await word('See what else changed then'))
    expect(JSON.parse(words().thread)).toEqual([{ from: '2026-11-02', to: '2026-12-23' }])
  })

  it('and only in the weeks that were not like the others, once they are over', async () => {
    const data = COHORTS.data.map((row, k) => ({
      ...row,
      people_series: [100, ...Array(2).fill([60, 60, 20, 20, 60, 60][k])],
    }))
    const { user, words } = page(AUTUMN, { '/api/retention': { ...COHORTS, data } })
    expect(
      await screen.findByRole('heading', {
        name: 'People who arrived between the weeks of Oct 26 and Nov 2 came back less',
      })
    ).toBeVisible()
    await user.click(await word('See what else changed then'))
    expect(JSON.parse(words().thread)).toEqual([{ from: '2026-10-26', to: '2026-11-08' }])
  })

  it('leads to who they are, when a single week is not like the others', async () => {
    const [last, ...others] = COHORTS.data.map((row) => ({ ...row, people_series: [100, 60, 60] }))
    const alone = { ...COHORTS, data: [last, { ...others[0], people_series: [100, 10, 10] }] }
    const { user, path, words } = page(AUTUMN, {
      '/api/retention': { ...alone, data: [...alone.data, ...others.slice(1)] },
    })
    expect(
      await screen.findByRole('heading', {
        name: 'People who arrived in the week of Nov 9 came back less',
      })
    ).toBeVisible()
    expect(screen.getByRole('heading', { name: 'These people, and the others' })).toBeVisible()
    await user.click(await word('See who they are'))
    expect(path()).toBe('/thread')
    expect(JSON.parse(words().thread)).toEqual([
      { analysis: 'lifecycle', count: 'New', row: '2026-11-09', unit: 'week' },
    ])
  })

  it('leads to each week when nobody is seen a month later', async () => {
    const lost = COHORTS.data.map((row) => ({ ...row, people_series: [100, 0, 0] }))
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

  describe('the people of a cohort', () => {
    const open = async (name: string, address = AUTUMN) => {
      const { user, path, words } = page(address)
      await user.click(await word(name))
      const { thread, ...others } = words()
      return { path: path(), thread: JSON.parse(thread), others }
    }
    const arrived = { analysis: 'lifecycle', count: 'New', row: '2026-11-02', unit: 'week' }

    it('are those who came for the first time in its week', async () => {
      expect(await open('Nov 2: 100 people')).toEqual({
        path: '/thread',
        thread: [arrived],
        others: expect.objectContaining({ from: '2026-09-14', to: '2026-12-13' }),
      })
    })

    it('came back in another week', async () => {
      const { thread } = await open('Nov 2, week 2: 60 of 100')
      expect(thread).toEqual([arrived, { from: '2026-11-16', to: '2026-11-22' }])
    })

    it('can come back after the days of the page', async () => {
      const short = '/retention?from=2026-09-30&to=2026-11-04&per=week'
      const { others } = await open('Nov 2, week 2: 60 of 100', short)
      expect(others).toMatchObject({ from: '2026-09-30', to: '2026-11-22' })
    })

    it('did the event of the page, when it has only one', async () => {
      const one = `${AUTUMN}&f_event_name=Signed+up`
      const { thread, others } = await open('Nov 2, week 1: 60 of 100', one)
      expect(thread).toEqual([
        { ...arrived, filters: { event_name: 'Signed up' } },
        { from: '2026-11-09', to: '2026-11-15' },
        { did: 'Signed up' },
      ])
      expect(others).not.toHaveProperty('f_event_name')
    })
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
