import { act, screen } from '@testing-library/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Word, type View } from '@stratif-io/design-system'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchPivot } from '@/lib/api'
import { useAppStore } from '@/stores'
import { openPage, type Answer } from '@/test/app'
import { useAsk } from '../../hooks/useAsk'
import { useScope } from '../../hooks/useScope'
import { QuestionPage } from '../QuestionPage'

const ADDRESS = '/trends?from=2026-09-14&to=2026-12-13&per=week&f_country=France'
const SQL = "SELECT COUNT(*) FROM events WHERE country = 'France'"

/** A page that counts the events of a country. */
function Counter({ views = ['chart', 'sql'] }: { views?: View[] }) {
  const { asked } = useScope()
  const ask = useAsk()
  const query = useQuery({
    queryKey: ['counter', asked],
    queryFn: () =>
      fetchPivot(
        { row_dimensions: [], measures: ['count_events'], ...asked },
        { meta: { cardName: 'Counter', querySnippet: 'events' } }
      ),
    placeholderData: keepPreviousData,
  })
  const events = query.data?.data[0]?.count_events
  return (
    <QuestionPage
      chart="counter"
      sentence={
        <>
          How many events in <Word name="Country">France</Word>, or{' '}
          <button onClick={() => ask({ filters: {} })}>everywhere</button>?
        </>
      }
      query={query}
      answer={query.data && { title: `${events} events`, detail: 'All of them.' }}
      isEmpty={events === 0}
      sql={query.data?.sql}
      words={{ Country: ["'France'"] }}
      views={views}
      table={<p>The table</p>}
    >
      <figure>The figure</figure>
    </QuestionPage>
  )
}
const total = (count_events: number) => ({ sql: SQL, data: [{ count_events }] })
const page = (answer: Answer = total(12), address = ADDRESS) =>
  openPage(<Counter />, address, { '/api/pivot?': answer })

afterEach(() => vi.useRealTimers())

describe('QuestionPage', () => {
  it('has a question, its answer and a figure', async () => {
    page()
    expect(await screen.findByRole('heading', { level: 1, name: '12 events' })).toBeVisible()
    expect(screen.getByText('The figure')).toBeVisible()
    expect(screen.getByText(/How many events in/)).toBeVisible()
  })

  it('says that it is asking', () => {
    page()
    expect(screen.getByRole('heading', { name: 'Asking your warehouse' })).toBeInTheDocument()
    expect(screen.queryByText('The figure')).not.toBeInTheDocument()
  })

  it('says what is being computed, the first time and at each new question', async () => {
    let send = (_: object) => {}
    const { user } = page(() => new Promise<object>((resolve) => (send = resolve)))
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    act(() => send(total(12)))
    expect(await screen.findByRole('heading', { name: '12 events' })).toBeVisible()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'everywhere' }))
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    act(() => send(total(80)))
    expect(await screen.findByRole('heading', { name: '80 events' })).toBeVisible()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('says what went wrong, and asks again', async () => {
    let answer: object = Response.json({ detail: 'The table is gone' }, { status: 400 })
    const { user } = page(() => answer)
    expect(await screen.findByText('The table is gone')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Check the connection' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    answer = total(12)
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: '12 events' })).toBeVisible()
  })

  it('leads to the settings of a warehouse that is not there', async () => {
    const detail = 'password authentication failed for user "reader"'
    const { user, path } = page(() => Response.json({ detail }, { status: 503 }))
    expect(
      await screen.findByRole('heading', { name: 'Your warehouse does not answer' })
    ).toBeVisible()
    expect(screen.getByText(detail)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Check the connection' }))
    expect(path()).toBe('/connections/one')
  })

  it('leads to the setup of a connection that has none', async () => {
    const detail = 'This connection does not know where its events are. Open its setup, or send…'
    const { user, path } = page(() => Response.json({ detail }, { status: 409 }))
    expect(
      await screen.findByRole('heading', { name: 'This connection is not set up yet' })
    ).toBeVisible()
    expect(screen.getByText(/^stratif.io has to know where its events are/)).toBeVisible()
    expect(screen.queryByText(detail)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open its setup' }))
    expect(path()).toBe('/connections/one')
  })

  it('shows the SQL behind the answer, and what the question put in it', async () => {
    const { user, words } = page()
    await user.click(await screen.findByRole('radio', { name: 'SQL' }))
    expect(screen.getByText("'France'").tagName).toBe('MARK')
    expect(screen.queryByText('The figure')).not.toBeInTheDocument()
    expect(words().view).toBe('sql')
  })

  it('starts with the first of its views, which the address does not say', async () => {
    const { user, words } = openPage(<Counter views={['table', 'sql']} />, ADDRESS, {
      '/api/pivot?': total(12),
    })
    expect(await screen.findByText('The table')).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'SQL' }))
    await user.click(screen.getByRole('radio', { name: 'Table' }))
    expect(words().view).toBeUndefined()
  })

  it('lights in the SQL the word under the pointer', async () => {
    const { user } = page(total(12), `${ADDRESS}&view=sql`)
    const mark = await screen.findByText("'France'")
    const before = mark.className
    await user.hover(screen.getByRole('button', { name: 'Country: France' }))
    expect(mark.className).not.toBe(before)
  })

  it('takes the SQL to its own page', async () => {
    const { user, path } = page(total(12), `${ADDRESS}&view=sql`)
    await user.click(await screen.findByRole('button', { name: 'Open in SQL' }))
    expect([path(), useAppStore.getState().pendingQueryStudioSql]).toEqual(['/query-studio', SQL])
  })

  it('goes to the same question from a program', async () => {
    const { user, path, words } = page(total(12), `${ADDRESS}&view=sql`)
    await user.click(await screen.findByRole('button', { name: 'From a program' }))
    expect(path()).toBe('/reference/api/pivot')
    expect(words()).toMatchObject({ measures: 'count_events', f_country: 'France' })
  })

  describe('when nothing matches', () => {
    it('says so, and goes to the last days that have something', async () => {
      const { user, words } = openPage(<Counter />, '/trends?from=2026-12-20&to=2026-12-22', {
        '/api/pivot?': total(0),
        '/api/pivot?date': { data: [{ date: '2026-12-01', count_events: 9 }] },
      })
      expect(await screen.findByRole('heading', { name: 'Nothing happened here' })).toBeVisible()
      expect(screen.queryByText('The figure')).not.toBeInTheDocument()
      await user.click(await screen.findByRole('button', { name: /See the 30 days up to Dec 1/ }))
      expect(words()).toMatchObject({ from: '2026-11-02', to: '2026-12-01' })
    })

    it('goes back to the first event when nothing happened for two years', async () => {
      const { user, words } = openPage(<Counter />, '/trends?from=2026-12-20&to=2026-12-22', {
        '/api/pivot?': total(0),
        '/api/pivot?date': { data: [] },
      })
      const all = { name: /See everything since the first event/ }
      await user.click(await screen.findByRole('button', all))
      expect(words()).toMatchObject({ period: 'all' })
    })

    it('looks at the conditions when the period has events', async () => {
      const { user, words } = openPage(
        <Counter />,
        '/trends?from=2026-12-01&to=2026-12-22&f_country=Peru',
        {
          '/api/pivot?': total(0),
          '/api/pivot?date': { data: [{ date: '2026-12-20', count_events: 9 }] },
        }
      )
      await user.click(await screen.findByRole('button', { name: /Take the conditions away/ }))
      expect(words().f_country).toBeUndefined()
    })

    it('goes back to everybody when it was only about some people', async () => {
      const { user, words } = openPage(
        <Counter />,
        '/trends?from=2026-12-01&to=2026-12-22&who=[{"thread":[{"did":"a"}]}]',
        {
          '/api/pivot?': total(0),
          '/api/pivot?date': { data: [{ date: '2026-12-20', count_events: 9 }] },
        }
      )
      await user.click(await screen.findByRole('button', { name: /See everybody again/ }))
      expect(words().who).toBeUndefined()
    })
  })

  it('keeps the answer before, faded, while the next one is on its way', async () => {
    let arrive = () => {}
    const later = new Promise<object>((resolve) => (arrive = () => resolve(total(40))))
    const { user } = page((asked) => (asked.has('filters') ? total(12) : later))
    const title = await screen.findByRole('heading', { name: '12 events' })
    await user.click(screen.getByRole('button', { name: 'everywhere' }))
    expect(title).toHaveClass('opacity-40')
    arrive()
    expect(await screen.findByRole('heading', { name: '40 events' })).not.toHaveClass('opacity-40')
  })
})
