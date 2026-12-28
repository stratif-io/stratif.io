import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openPage, type Answer } from '@/test/app'
import { PathsPage } from '../PathsPage'

const AUTUMN = 'from=2026-09-14&to=2026-12-13&per=week'
const row = (path: string, people: number, seconds: number | null = null) => ({
  path,
  unique_users: people,
  occurrence_count: people,
  avg_time_to_complete: seconds,
})
const LIST = [
  row('Signed up -> Created project -> Upgraded plan', 12, 7500),
  row('Signed up -> Opened project -> Created project -> Upgraded plan', 6, 86_400),
  row('Signed up -> Upgraded plan', 2, 60),
]
const TREE = [
  row('Signed up -> Created project', 60),
  row('Signed up -> Created project -> Opened project', 40),
  row('Signed up -> Opened project', 30),
]
const MANY = Array.from({ length: 12 }, (_, i) => row(`Signed up -> Step ${i} -> Upgraded plan`, 1))
const WAYS = (asked: URLSearchParams) => ({
  sql: "SELECT … WHERE path[1] = 'Signed up'",
  data: asked.has('start_event') && asked.has('end_event') ? LIST : TREE,
})
const page = (words = '', answers: Record<string, Answer> = {}) =>
  openPage(<PathsPage />, `/paths?${AUTUMN}${words}`, { '/api/path-analysis': WAYS, ...answers })
const BOTH = '&start=Signed+up&end=Upgraded+plan'

const title = (name: string) => screen.findByRole('heading', { name })
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const option = (name: string) => screen.findByRole('option', { name })
const sentence = () => document.querySelector('p')!.textContent

afterEach(() => vi.useRealTimers())

describe('Paths', () => {
  it('starts from a first step that makes sense, and puts it in the address', async () => {
    const { words } = page()
    expect(await title('After “Signed up”, 60% go to “Created project”')).toBeVisible()
    expect(words()).toMatchObject({ start: 'Signed up' })
    expect(sentence()).toMatch(
      /^Which way do people go from Signed up to anywhere, in up to 5 steps, +between Sep 14 and/
    )
  })

  it('asks all that an address says, but never keeps a single event', async () => {
    const { asked } = page(
      `${BOTH}&min=3&max=6&maxTime=30&timeUnit=minutes&groupBy=session_id&top=20&f_event_name=Signed+up&f_country=FR`
    )
    await title('18 of 20 people go through “Created project”')
    expect(asked('/api/path-analysis')).toEqual([
      {
        start_event: 'Signed up',
        end_event: 'Upgraded plan',
        min_path_length: '3',
        max_path_length: '6',
        max_time_between_events: '30',
        time_unit: 'minutes',
        group_by: 'session_id',
        top_n: '20',
        start_date: '2026-09-14',
        end_date: '2026-12-13',
        filters: '{"country":"FR"}',
        connection_id: 'one',
      },
    ])
    expect(sentence()).toMatch(
      /^Which way do people go from Signed up to Upgraded plan, in up to 6 steps, but at least 3, each within 30 minutes of the last, in one visit, +between Sep 14 and Dec 13, in France/
    )
  })

  it('opens the first way, or any of them, as a funnel', async () => {
    const first = page(BOTH)
    await first.user.click(await button('See the first one as a funnel'))
    expect([first.path(), first.words().events]).toEqual([
      '/funnel',
      'Signed up,Created project,Upgraded plan',
    ])
    first.close()
    const last = page(BOTH)
    await last.user.click(await button('Signed up, then Upgraded plan'))
    expect([last.path(), last.words().events]).toEqual(['/funnel', 'Signed up,Upgraded plan'])
  })

  it('opens a way with a comma in a name', async () => {
    const data = [row('Signed up, with Google -> Upgraded plan', 12)]
    const { user, words } = page(BOTH, { '/api/path-analysis': { data } })
    await user.click(await button('See the first one as a funnel'))
    expect(words().events).toBe('Signed up\\, with Google,Upgraded plan')
  })

  it('becomes a tree when one end is open, and leads back to a list', async () => {
    const { user, words, asked } = page(BOTH)
    await user.click(await button('To: Upgraded plan'))
    await user.click(await option('anywhere'))
    await user.click(await button('See the ways that end with “Upgraded plan”'))
    expect(await title('18 of 20 people go through “Created project”')).toBeVisible()
    expect(words()).toMatchObject({ start: 'Signed up', end: 'Upgraded plan' })
    expect(asked('/api/path-analysis')[0]).toMatchObject({ end_event: 'Upgraded plan' })
  })

  it('goes back in time from an event', async () => {
    page('&end=Upgraded+plan', {
      '/api/path-analysis': { data: [row('Created project -> Upgraded plan', 15)] },
    })
    expect(await title('Before “Upgraded plan”, 75% come from “Created project”')).toBeVisible()
    expect(await button('See the ways that start with “Signed up”')).toBeVisible()
  })

  it('does not open both ends', async () => {
    const { user } = page('&start=Signed+up')
    await user.click(await button('From: Signed up'))
    await option('Created project')
    expect(screen.queryByRole('option', { name: 'anywhere' })).not.toBeInTheDocument()
  })

  it('sets limits, changes them and takes them away', async () => {
    const { user, words } = page(BOTH)
    const pick = async (word: string, choice: string) => {
      await user.click(await button(word))
      await user.click(await option(choice))
    }
    await pick('Steps: 5 steps', '7 steps')
    await pick('Add a limit', 'at least 3 steps')
    await pick('At least: 3', '4 steps')
    await pick('Add a limit', '30 minutes at most between two steps')
    await pick('Time: 30', '5')
    await pick('Unit of time: minutes', 'hours')
    await pick('Add a limit', 'in one visit')
    expect(words()).toMatchObject({
      max: '7',
      min: '4',
      maxTime: '5',
      timeUnit: 'hours',
      groupBy: 'session_id',
    })
    expect(screen.queryByRole('button', { name: 'Add a limit' })).not.toBeInTheDocument()

    await user.click(await button('At least: 4'))
    await user.click(await button('Remove this limit'))
    await user.click(await button('Time: 5'))
    await user.click(await button('Remove this limit'))
    await pick('Visits: one visit', 'any number of visits')
    await pick('Steps: 7 steps', '5 steps')
    expect(Object.keys(words()).sort()).toEqual(['conn', 'end', 'from', 'per', 'start', 'to'])
  })

  it('shows every way in a table, with a funnel behind each', async () => {
    const { user, path } = page(`${BOTH}&view=table`)
    const rows = await screen.findAllByRole('row')
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole('cell')
        .map(({ textContent }) => textContent)
    expect(cells(rows[1])).toEqual([
      'Signed up, Created project, Upgraded plan',
      '3',
      '12',
      '12',
      '2h 05m',
    ])
    await user.click(await button('Signed up, Created project, Upgraded plan'))
    expect(path()).toBe('/funnel')
  })

  it('has no column for the time when the warehouse does not say it', async () => {
    page('&start=Signed+up&view=table')
    const heads = await screen.findAllByRole('columnheader')
    expect(heads.map(({ textContent }) => textContent)).toEqual(['Way', 'Steps', 'People', 'Times'])
  })

  it('leads to the table when the figure cannot show every way', async () => {
    const { user, words } = page(BOTH, { '/api/path-analysis': { data: MANY } })
    await user.click(await button('See all 12 ways in a table'))
    expect(words().view).toBe('table')
  })

  it('does not say that these are all the ways when there may be more', async () => {
    page(`${BOTH}&top=12`, { '/api/path-analysis': { data: MANY } })
    expect(await button('See the 12 most common ways in a table')).toBeVisible()
  })

  it('shows its SQL', async () => {
    page(`${BOTH}&view=sql`)
    expect(await screen.findByText("'Signed up'")).toBeVisible()
  })

  it('offers more steps when nobody gets there', async () => {
    const { user, words } = page(BOTH, { '/api/path-analysis': { data: [] } })
    await title('Nobody goes from one to the other in 5 steps')
    await user.click(await button('Allow 10 steps'))
    expect(words().max).toBe('10')
  })

  it('has nothing to say about an event that did not happen', async () => {
    page('&start=Closed+account', { '/api/path-analysis': { data: [] } })
    expect(await title('Nothing happened here')).toBeVisible()
  })

  it('says why when it cannot know the events', async () => {
    page('', { '/api/pivot?event_name': () => Promise.reject(new Error('No table events')) })
    expect(await screen.findByRole('alert')).toHaveTextContent('No table events')
  })

  it('has nothing to say about a warehouse without events', async () => {
    page('', { '/api/pivot?event_name': { data: [] } })
    expect(await title('Nothing happened here')).toBeVisible()
  })
})
