import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openPage, type Answer } from '@/test/app'
import { FunnelPage } from '../FunnelPage'

const AUTUMN = 'from=2026-09-14&to=2026-12-13&per=week'
const FUNNEL = (asked: URLSearchParams) => ({
  sql: ["SELECT … WHERE event_name = 'Signed up'", 'SELECT COUNT(*)'],
  data: asked
    .get('events')!
    .split(',')
    .map((event, i) => ({ event, users: [1000, 600, 500, 300][i], occurrences: 1000 })),
})
const page = (address = `/funnel?${AUTUMN}`, answers: Record<string, Answer> = {}) =>
  openPage(<FunnelPage />, address, { '/api/path-funnel': FUNNEL, ...answers })
const sentence = () => document.querySelector('p')!.textContent
const word = (name: string | RegExp) => screen.findByRole('button', { name })

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Funnel', () => {
  it('starts with steps that make sense, and puts them in the address', async () => {
    const { words } = page()
    expect(
      await screen.findByRole('heading', { name: '400 people stop before “Opened project”' })
    ).toBeVisible()
    expect(words().events).toBe('Signed up,Opened project,Created project,Upgraded plan')
    expect(sentence()).toMatch(
      /^How many people did Signed up, then Opened project, then Created project, then Upgraded plan +between Sep 14/
    )
  })

  it('knows that a page is seen, not done', async () => {
    page(`/funnel?${AUTUMN}&events=/demo,/pricing,Signed+up,/welcome`)
    await screen.findByText(/^That is 40%/)
    expect(sentence()).toMatch(
      /^How many people saw \/demo, then \/pricing, then did Signed up, then saw \/welcome /
    )
  })

  it('asks about the steps of the address', async () => {
    const { asked } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project`)
    await screen.findByText(/^That is 40%/)
    expect(asked('/api/path-funnel')).toEqual([
      expect.objectContaining({ events: 'Signed up,Opened project', start_date: '2026-09-14' }),
    ])
  })

  it('changes a step, adds one, and takes one away', async () => {
    const { user, words } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project`)
    await user.click(await word('Step 2: Opened project'))
    await user.click(await screen.findByRole('option', { name: 'Created project' }))
    expect(words().events).toBe('Signed up,Created project')
    await user.click(await word('Add a step'))
    await user.click(await screen.findByRole('option', { name: 'Upgraded plan' }))
    expect(words().events).toBe('Signed up,Created project,Upgraded plan')
    await user.click(await word('Step 1: Signed up'))
    await user.click(await word('Remove this step'))
    expect(words().events).toBe('Created project,Upgraded plan')
  })

  it('keeps two steps at least', async () => {
    const { user } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project`)
    await user.click(await word('Step 1: Signed up'))
    expect(screen.queryByRole('button', { name: 'Remove this step' })).not.toBeInTheDocument()
  })

  it('follows those who got to a step, or stopped before it', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360)
    const address = `/funnel?${AUTUMN}&events=Signed+up,Opened+project,Created+project`
    const follow = async (name: string) => {
      const { user, words, path, close } = page(address)
      await user.click(await word(name))
      const taken = [path(), JSON.parse(words().thread)]
      close()
      return taken
    }
    const [signed, opened] = [{ did: 'Signed up' }, { did: 'Opened project' }]
    expect(await follow('Follow the 600 people of this step')).toEqual([
      '/thread',
      [signed, opened],
    ])
    expect(await follow('Follow the 400 people who stopped here')).toEqual([
      '/thread',
      [signed, { ...opened, not: true }],
    ])
  })

  it('remembers the last steps of this connection', async () => {
    const first = page(`/funnel?${AUTUMN}&events=Signed+up,Created+project`)
    await screen.findByText(/^That is 40%/)
    first.close()
    const { words } = page()
    await waitFor(() => expect(words().events).toBe('Signed up,Created project'))
  })

  it('never keeps only some events: the other steps would be empty', async () => {
    const { asked } = page(`/funnel?${AUTUMN}&f_event_name=Signed+up&f_country=FR`)
    await screen.findByText(/^That is 40%/)
    expect(asked('/api/path-funnel')[0].filters).toBe('{"country":"FR"}')
    expect(sentence()).not.toMatch(/event Signed up/)
  })

  it('shows the numbers in a table, and its SQL', async () => {
    const { user } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project&view=table`)
    const rows = await screen.findAllByRole('row')
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole('cell')
        .map(({ textContent }) => textContent)
    expect(cells(rows[2])).toEqual(['Opened project', '600', '60%', '60%', '400', '1,000'])
    await user.click(screen.getByRole('radio', { name: 'SQL' }))
    expect(await screen.findByText(/'Signed up'/)).toBeVisible()
  })

  it('leads to the ways between the first and the last step', async () => {
    const { user, path, words } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project`)
    await user.click(await word(/^See the ways/))
    expect([path(), words()]).toEqual([
      '/paths',
      expect.objectContaining({ start: 'Signed up', end: 'Opened project', from: '2026-09-14' }),
    ])
  })

  it('finds its steps in older events when nothing is recent', async () => {
    const steps = ['Signed up', 'Upgraded plan']
    const { words } = page(undefined, {
      '/api/path-funnel/first-steps': (asked) => ({ steps: asked.has('start_date') ? [] : steps }),
    })
    await waitFor(() => expect(words().events).toBe('Signed up,Upgraded plan'))
  })

  it('says why when the server cannot find its steps', async () => {
    const lost = () => Promise.reject(new Error('Too many events'))
    page(undefined, { '/api/path-funnel/first-steps': lost })
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many events')
  })

  it('says why when it cannot know the events', async () => {
    const lost = () => Promise.reject(new Error('No table events'))
    page(undefined, { '/api/pivot?event_name': lost })
    expect(await screen.findByRole('alert')).toHaveTextContent('No table events')
  })

  it('has nothing to say about a warehouse without events', async () => {
    page(undefined, { '/api/pivot?event_name': { data: [] } })
    expect(await screen.findByRole('heading', { name: 'Nothing happened here' })).toBeVisible()
  })
})
