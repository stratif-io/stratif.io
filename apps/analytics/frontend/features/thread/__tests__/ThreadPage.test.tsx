import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/stores'
import { openPage, type Answer } from '@/test/app'
import type { Stitch, ThreadLine, ThreadLook } from '@/types'
import { ThreadPage } from '../ThreadPage'

const AUTUMN = 'from=2026-09-28&to=2026-12-20&per=week'
const ICELAND: Stitch = { is: 'country', value: 'IS' }
const DEMO: Stitch = { did: 'demo' }

const look = (kind: ThreadLook['kind'], rows: [Stitch, number][], more = {}): ThreadLook => ({
  kind,
  values: rows.length,
  first: false,
  rows: rows.map(([stitch, people]) => ({ stitch, people, others: null, stands_out: false })),
  ...more,
})
const country = (...rows: [Stitch, number][]) =>
  look('property', rows, { property: 'country', first: true })
const line = (people: number, ...looks: ThreadLook[]): ThreadLine => ({
  people,
  others: 0,
  split: null,
  looks,
  sql: `SELECT ${people}`,
})

/** What the server says at the end of each thread. */
const LINES: Record<string, ThreadLine> = {
  '': line(
    500,
    country([ICELAND, 350], [{ is: 'country', value: 'FR' }, 30]),
    look('events', [[DEMO, 200]]),
    look('time', [
      [{ from: '2026-11-02', to: '2026-11-08' }, 300],
      [{ from: '2026-11-09', to: '2026-11-15' }, 200],
    ])
  ),
  IS: line(350, look('events', [[DEMO, 70]], { first: true })),
  'not IS': line(150, country([{ is: 'country', value: 'FR' }, 30])),
  demo: line(200, look('next', [[{ stopped: true }, 120]], { first: true })),
}
const nameOf = (stitch: { is?: string; value?: string; did?: string; not?: boolean }) =>
  [stitch.not && 'not', stitch.value ?? stitch.did].filter(Boolean).join(' ')
const server = (asked: URLSearchParams) => {
  if (asked.get('look'))
    return line(
      500,
      look('property', [[{ is: 'plan', value: 'Team' }, 100]], { property: 'plan', first: true })
    )
  const thread = JSON.parse(asked.get('thread') ?? '[]')
  return LINES[thread.map(nameOf).join()]
}

const page = (thread: Stitch[] = [], answers: Record<string, Answer> = {}) =>
  openPage(
    <ThreadPage />,
    `/thread?${AUTUMN}${thread.length ? `&thread=${encodeURIComponent(JSON.stringify(thread))}` : ''}`,
    { '/api/thread': server, ...answers }
  )
const title = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const lines = () =>
  screen
    .getAllByRole('listitem')
    .filter((item) => item.querySelector('strong'))
    .map((item) => item.querySelector('strong')!.parentElement!.textContent)

afterEach(() => vi.useRealTimers())

describe('Thread', () => {
  it('starts with everybody, and says what is the most common', async () => {
    const { asked } = page()
    expect(await title('500 people came')).toBeVisible()
    expect(await screen.findByText(/^70% were in Iceland, more than/)).toBeVisible()
    expect(asked('/api/thread')).toEqual([
      { connection_id: 'one', start_date: '2026-09-28', end_date: '2026-12-20' },
    ])
  })

  it('goes on with the people of a row, whose number it already knows', async () => {
    let answer = (_: object) => {}
    const late = (asked: URLSearchParams) =>
      asked.get('thread') ? new Promise<object>((give) => (answer = give)) : LINES['']
    const { user, words } = page([], { '/api/thread': late })
    await user.click(await button('Iceland: 350, 70%'))
    expect(JSON.parse(words().thread)).toEqual([ICELAND])
    expect(await title('350 of the 500 people were in Iceland')).toBeVisible()
    expect(lines()).toEqual(['500people came', '350of them were in IcelandThe 150 others'])
    answer(LINES.IS)
    expect(await screen.findByText(/^20% did “demo”/)).toBeVisible()
  })

  it('opens on lines that are folded already, whatever the time that their numbers take', async () => {
    page([ICELAND], { '/api/thread': () => new Promise<object>(() => {}) })
    expect(await screen.findByText('Iceland')).toBeVisible()
    expect(screen.getAllByRole('tablist')).toHaveLength(1)
  })

  it('does not say the opposite of a line, while its number is on its way', async () => {
    page([{ returned: true, not: true }], { '/api/thread': () => new Promise<object>(() => {}) })
    expect(await screen.findByText('Came on a single day')).toBeVisible()
    expect(screen.queryByText('Came back on another day')).toBeNull()
  })

  it('can be cut at a line whose own question was refused', async () => {
    const refused = () => Response.json({ detail: 'Too long' }, { status: 400 })
    page([DEMO], { '/api/thread': (asked) => (asked.get('thread') ? LINES.demo : refused()) })
    expect(await screen.findByText('Stopped there')).toBeVisible()
    expect(await button('Reopen')).toBeVisible()
  })

  it('leaves its rows to a line, when what follows cannot be known', async () => {
    const refused = () => Response.json({ detail: 'No such event' }, { status: 400 })
    page([{ did: 'gone' }], {
      '/api/thread': (asked) => (asked.get('thread') ? refused() : LINES['']),
    })
    expect(await button('demo: 200, 40%')).toBeVisible()
  })

  it('looks, after an event, at all that they did afterwards', async () => {
    page([DEMO])
    expect(await screen.findByRole('tab', { name: 'Afterwards' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('goes on without them, and comes back to them', async () => {
    const { user, words } = page()
    await user.click(await button('without Iceland'))
    expect(await title('150 of the 500 people were not in Iceland')).toBeVisible()
    await user.click(await button('The 350 others'))
    expect(JSON.parse(words().thread)).toEqual([ICELAND])
  })

  it('turns to the others in the same place', async () => {
    const { user } = page([ICELAND])
    const lineOf = async (people: string) =>
      (await screen.findByText(people, { selector: 'strong' })).closest('li')
    const place = await lineOf('350')
    await user.click(await button('The 150 others'))
    expect(await lineOf('150')).toBe(place)
  })

  it('cuts the thread at a line, that opens where it was', async () => {
    const { user, words } = page([DEMO])
    await title('200 of the 500 people did “demo”')
    await user.click(await button('Reopen'))
    expect(words().thread).toBeUndefined()
    expect(await screen.findByRole('tab', { name: 'Events' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('opens another look without another question', async () => {
    const { user, asked } = page()
    await user.click(await screen.findByRole('tab', { name: 'Events' }))
    expect(await button('demo: 200, 40%')).toBeVisible()
    expect(asked('/api/thread')).toHaveLength(1)
  })

  it('draws the time, and a click takes a week', async () => {
    const { user, words } = page()
    await user.click(await screen.findByRole('tab', { name: 'Time' }))
    expect(await screen.findByText(/^60% came between Nov 2 and Nov 8, more than/)).toBeVisible()
    expect(words().look).toBe('time')
  })

  it('looks at any other property', async () => {
    const { user, asked } = page()
    await user.click(await button('Look at another property'))
    await user.click(await screen.findByRole('option', { name: 'plan' }))
    expect(await button('Team: 100, 20%')).toBeVisible()
    expect(screen.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true')
    expect(asked('/api/thread')[0].look).toBe('plan')
  })

  it('has a row for a choice that is not among the first ones', async () => {
    const thread: Stitch[] = [{ from: '2026-11-01', to: '2026-11-30' }]
    page(thread, {
      '/api/thread': (asked: URLSearchParams) => LINES[asked.get('thread') ? 'IS' : ''],
    })
    expect(await screen.findByText('November')).toBeVisible()
  })

  it('can be read as a table', async () => {
    const { user } = page([ICELAND])
    await title('350 of the 500 people were in Iceland')
    await user.click(screen.getByRole('radio', { name: 'Table' }))
    const rows = screen
      .getAllByRole('row')
      .map((row) => [...row.children].map((c) => c.textContent))
    await waitFor(() =>
      expect(rows).toEqual([
        ['Who', 'People', 'Of the line above', 'Of everybody'],
        ['people came', '500', '', '100%'],
        ['of them were in Iceland', '350', '70%', '70%'],
      ])
    )
  })

  it('takes these people to another page, with the words it was left with', async () => {
    const { user, words, path } = page([DEMO, ICELAND], {
      '/api/thread': (asked: URLSearchParams) => LINES[asked.get('thread') ? 'IS' : ''],
    })
    act(() => useAppStore.setState({ pageWords: { '/funnel': 'events=a,b' } }))
    await user.click(await button('See them in…'))
    const pages = screen.getAllByRole('menuitem').map(({ textContent }) => textContent)
    expect(pages).toContain('Peopleone by one')
    await user.click(screen.getByRole('menuitem', { name: /^Funnel/ }))
    expect(path()).toBe('/funnel')
    expect(words()).toMatchObject({ events: 'a,b', from: '2026-09-28', to: '2026-12-20' })
    expect(JSON.parse(words().who)).toEqual([
      { from: '2026-09-28', to: '2026-12-20', thread: [DEMO, ICELAND] },
    ])
  })

  it('has nobody to take there before the first choice', async () => {
    page()
    await title('500 people came')
    expect(screen.queryByRole('button', { name: 'See them in…' })).not.toBeInTheDocument()
  })

  it('starts again with everybody', async () => {
    const { user, words } = page([ICELAND])
    await user.click(await button('Start again with everybody'))
    expect(words().thread).toBeUndefined()
  })

  it('says why a line has no answer, under those that have one', async () => {
    const broken = (asked: URLSearchParams) =>
      asked.get('thread') ? Promise.reject(new Error('Too slow')) : LINES['']
    page([ICELAND], { '/api/thread': broken })
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(within(screen.getAllByRole('list')[0]).getByText('500')).toBeVisible()
  })
})
