import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openPage, type Answer } from '@/test/app'
import { PeoplePage } from '../PeoplePage'

const AUTUMN = 'from=2026-09-14&to=2026-12-13&per=week'
const LIST = '/api/users'
const MILES = '/api/users/miles_ellison/events'

const somebody = (user_id: string, event_count = 2) => ({
  user_id,
  event_count,
  first_seen: '2026-12-01T10:00:00',
  last_seen: '2026-12-13T23:51:30.674369',
})
const did = (event_name: string, timestamp: string, properties = {}) => ({
  event_name,
  timestamp,
  properties: { country: 'US', plan: 'Free', session_id: 's_1', ...properties },
})
const LIFE = [
  did('Opened project', '2026-12-13T23:50:31', { plan: 'Business' }),
  did('Upgraded plan', '2026-12-03T21:25:33', { plan: 'Business' }),
  did('Completed task', '2026-12-03T21:14:54'),
  did('Created project', '2026-11-26T16:51:46'),
  did('Signed up', '2026-11-26T16:47:37'),
]
const NAMES = ['prescott.pearl', 'miles_ellison', 'naoki_okada']
const known = NAMES.map((name) => somebody(name))
const page = (words = '', answers: Record<string, Answer> = {}) =>
  openPage(<PeoplePage />, `/people?${AUTUMN}${words}`, {
    [LIST]: { total: 3, limit: 50, offset: 0, data: known },
    '/api/users/prescott.pearl/events': { data: LIFE.slice(0, 1) },
    [MILES]: { data: LIFE },
    ...answers,
  })

const title = (name: string) => screen.findByRole('heading', { name })
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const line = (name: string) => button(new RegExp(`^${name}`))
const list = () => within(screen.getByRole('region', { name: 'People' }))
const visits = () =>
  within(screen.getByRole('list', { name: 'Visits' }))
    .getAllByRole('button', { name: /^\w+ \d+, / })
    .map((visit) => visit.textContent)
const isOpen = (visit: HTMLElement) => visit.getAttribute('aria-expanded')

afterEach(() => vi.useRealTimers())

describe('People', () => {
  it('shows who was here last, and puts them in the address', async () => {
    const { words, asked } = page('&f_country=US')
    expect(await title('prescott.pearl')).toBeVisible()
    expect(await screen.findByText('1 event in 1 visit, on Dec 13.')).toBeVisible()
    expect(words().person).toBe('prescott.pearl')
    expect(document.querySelector('p')!.textContent).toMatch(
      /^Who was here between Sep 14 and Dec 13, in the United States, on all devices\?/
    )
    expect(asked(LIST)).toEqual([
      {
        start_date: '2026-09-14',
        end_date: '2026-12-13',
        filters: '{"country":"US"}',
        limit: '50',
        connection_id: 'one',
      },
    ])
  })

  it('says how much each of them did, and when for the last time', async () => {
    page('', { [LIST]: { total: 1, data: [somebody('prescott.pearl', 1253)] } })
    expect(await line('prescott.pearl')).toHaveTextContent(
      'prescott.pearl1,253 events, Dec 13 at 23:51'
    )
    expect(list().getByText('1 person')).toBeVisible()
  })

  it('shows somebody else', async () => {
    const { user, words } = page()
    expect(await line('prescott.pearl')).toHaveAttribute('aria-pressed', 'true')
    await user.click(await line('miles_ellison'))
    expect(await title('miles_ellison')).toBeVisible()
    expect(await screen.findByText('5 events in 3 visits, from Nov 26 to Dec 13.')).toBeVisible()
    expect(words().person).toBe('miles_ellison')
    expect(await line('prescott.pearl')).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the person of an address, in the list or not', async () => {
    page('&person=quinn.dean', { '/api/users/quinn.dean/events': { data: LIFE.slice(2) } })
    expect(await title('quinn.dean')).toBeVisible()
    expect(await screen.findByText('3 events in 2 visits, from Nov 26 to Dec 3.')).toBeVisible()
  })

  describe('when a condition is added', () => {
    /** Only these people are in France. The list starts with the first ones. */
    const inFrance = async (names: string[], further: string[] = []) => {
      const opened = page('&person=miles_ellison', {
        [LIST]: (asked) => {
          const { country, user_id } = JSON.parse(asked.get('filters') ?? '{}')
          if (country !== 'FR') return { total: 3, data: known }
          const all = [...names, ...further].filter((name) => !user_id || name === user_id)
          const data = (user_id ? all : names).map((name) => somebody(name))
          return { total: all.length, data }
        },
        '/api/pivot?country': { data: [{ country: 'FR', unique_users: 12 }] },
        '/api/users/naoki_okada/events': { data: LIFE.slice(3) },
      })
      await title('miles_ellison')
      await opened.user.click(await button('Country: all countries'))
      await opened.user.click(await screen.findByRole('option', { name: /France/ }))
      await waitFor(() => expect(list().queryAllByRole('listitem')).toHaveLength(names.length))
      return opened
    }

    it('shows somebody that it finds, never the one that it leaves out', async () => {
      const { words, back } = await inFrance(['naoki_okada'])
      expect(await title('naoki_okada')).toBeVisible()
      expect(words()).toMatchObject({ person: 'naoki_okada', f_country: 'FR' })
      back()
      expect(await title('miles_ellison')).toBeVisible()
    })

    it('keeps the same person when it finds them', async () => {
      const { words } = await inFrance(['naoki_okada', 'miles_ellison'])
      expect(await title('miles_ellison')).toBeVisible()
      expect(words().person).toBe('miles_ellison')
    })

    it.each([
      ['finds them further than the list goes', ['miles_ellison'], 'miles_ellison'],
      ['has a long list, without them', [], 'naoki_okada'],
    ])('looks for them when it %s', async (_, there, shown) => {
      const others = Array.from({ length: 60 }, (_, i) => `person ${i}`)
      const { words, asked } = await inFrance(['naoki_okada'], [...others, ...there])
      await waitFor(() => expect(asked(LIST)[0].filters).toContain('user_id'))
      expect(await title(shown)).toBeVisible()
      await waitFor(() => expect(words().person).toBe(shown))
      expect(asked(LIST)).toHaveLength(3)
    })
  })

  it('says when the warehouse does not know them', async () => {
    page('&person=nobody', { '/api/users/nobody/events': { data: [] } })
    expect(await screen.findByText('Your warehouse has no event of theirs.')).toBeVisible()
  })

  it('finds somebody by a part of their ID, wherever they are', async () => {
    const { user, asked } = page('&person=miles_ellison', {
      [LIST]: (asked) =>
        asked.has('search')
          ? { total: 1, data: [somebody('willa.farrell')] }
          : { total: 7520, data: known },
    })
    expect(await screen.findByText('7,520 people')).toBeVisible()
    await user.type(screen.getByRole('searchbox', { name: 'Find a user ID' }), 'Farr')
    expect(await line('willa.farrell')).toBeVisible()
    expect(asked(LIST).map(({ search }) => search)).toEqual(['Farr', undefined])
    expect(await title('miles_ellison')).toBeVisible()
  })

  it('says when nobody of these days has these letters in their ID: an e-mail is not looked at', async () => {
    const { user } = page('', {
      [LIST]: (asked) => (asked.has('search') ? { total: 0, data: [] } : { total: 3, data: known }),
    })
    await line('miles_ellison')
    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(await screen.findByText('Nobody with “zzz” in their ID was here')).toBeVisible()
  })

  it('does not say that there is nobody before it knows', async () => {
    const { user, asked } = page('', {
      [LIST]: (asked) =>
        ({ zzz: { total: 0, data: [] }, mil: new Promise<never>(() => {}) })[
          asked.get('search') ?? ''
        ] ?? { total: 3, data: known },
    })
    await user.type(await screen.findByRole('searchbox'), 'zzz')
    const nobody = await screen.findByText('Nobody with “zzz” in their ID was here')
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'mil')
    await waitFor(() => expect(asked(LIST)[0].search).toBe('mil'))
    expect(nobody).toHaveTextContent('Nobody with “zzz” in their ID was here')
  })

  it('goes on after the first fifty', async () => {
    const more = Array.from({ length: 60 }, (_, i) => somebody(`person ${i}`))
    const { user } = page('&person=miles_ellison', {
      [LIST]: (asked) => {
        const offset = Number(asked.get('offset'))
        return { total: 60, limit: 50, offset, data: more.slice(offset, offset + 50) }
      },
    })
    await user.click(await button('Show more'))
    expect(await line('person 59')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('goes from one to the next with the arrows, and comes back with Tab', async () => {
    const { user } = page('&person=miles_ellison')
    ;(await line('miles_ellison')).focus()
    await user.keyboard('{ArrowDown}')
    expect(await line('naoki_okada')).toHaveFocus()
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}')
    expect(await line('prescott.pearl')).toHaveFocus()
    expect(
      list()
        .getAllByRole('button', { name: /events, / })
        .map((one) => one.tabIndex)
    ).toEqual([-1, 0, -1])
  })

  it('says that nobody was here at all', async () => {
    page('', { [LIST]: { total: 0, data: [] } })
    expect(await title('Nothing happened here')).toBeVisible()
  })

  it('keeps the list when it cannot show somebody, and tries again', async () => {
    const answer = vi.fn(() => ({ data: LIFE }))
    answer.mockImplementationOnce(() => {
      throw new Error('The warehouse is asleep.')
    })
    const { user } = page('&person=miles_ellison', { [MILES]: answer })
    await user.click(await button('Try again'))
    expect(await screen.findByText(/^5 events in 3 visits/)).toBeVisible()
    expect(await line('naoki_okada')).toBeVisible()
  })
})

describe('Somebody', () => {
  const miles = (answers?: Record<string, Answer>) => page('&person=miles_ellison', answers)

  it('has their life on one line, with the first time of each step', async () => {
    miles()
    expect(await screen.findByText('Upgraded plan, Dec 3')).toBeVisible()
    expect(screen.getByText('Signed up, Nov 26')).toBeVisible()
    expect(screen.getByText('Opened project, Dec 13')).toBeVisible()
    expect(screen.queryByText('Completed task, Dec 3')).toBeNull()
  })

  it('has their visits, the last one first, and opens one at a time', async () => {
    const { user } = miles()
    const last = await button(/^Dec 13, /)
    expect(visits()).toEqual(['Dec 1323:50', 'Dec 321:14, 10m 39s', 'Nov 2616:47, 4m 09s'])
    expect(isOpen(last)).toBe('true')
    await user.click(await button(/^Nov 26, /))
    expect(await button('16:47:37 Signed up')).toBeVisible()
    expect(isOpen(last)).toBe('false')
    await user.click(await button(/^Nov 26, /))
    expect(screen.queryByRole('button', { name: '16:47:37 Signed up' })).toBeNull()
  })

  it('starts at the last visit where they did a step for the first time', async () => {
    miles({ [MILES]: { data: [did('Completed task', '2026-12-20T08:00:00'), ...LIFE.slice(1)] } })
    expect(await button('21:25:33 Upgraded plan')).toBeVisible()
    expect(isOpen(await button(/^Dec 20, /))).toBe('false')
  })

  it('says all that an event says', async () => {
    const { user } = miles()
    await user.click(await button(/^Dec 3, /))
    await user.click(await button('21:14:54 Completed task'))
    const said = screen.getByRole('group', { name: 'Completed task' })
    expect(
      within(said)
        .getAllByRole('term')
        .map((term) => term.textContent)
    ).toEqual(['Country', 'Plan', 'session_id'])
    expect(within(said).getByText('Free')).toBeVisible()
  })

  it('has what we know of them since their last event', async () => {
    miles()
    const said = await screen.findByRole('group', { name: 'miles_ellison' })
    expect(said).toHaveTextContent('CountryUnited StatesPlanBusiness')
  })

  const older = (many: object[]): Record<string, Answer> => ({
    [MILES]: (asked) => {
      const offset = Number(asked.get('offset'))
      return { data: many.slice(offset, offset + Number(asked.get('limit'))) }
    },
  })
  /** One thing a minute, the last one on Dec 13 at midnight. */
  const busy = (length: number, name: (i: number) => string = () => 'Completed task') =>
    Array.from({ length }, (_, i) =>
      did(name(i), new Date(Date.UTC(2026, 11, 13) - i * 60_000).toISOString())
    )

  it('says that there are older events, and goes and gets them', async () => {
    const { user } = miles(older(busy(503)))
    expect(
      await screen.findByText('The last 500 events, in 1 visit, from Dec 12 to Dec 13.')
    ).toBeVisible()
    await user.click(await button('Show older events'))
    expect(await screen.findByText(/^503 events in 1 visit/)).toBeVisible()
    await waitFor(() => expect(screen.queryByRole('button', { name: /older/ })).toBeNull())
  })

  it('knows the first time of a step only once it has seen everything', async () => {
    const { user } = miles(
      older(busy(503, (i) => (i === 0 || i === 502 ? 'Created project' : 'Completed task')))
    )
    const more = await button('Show older events')
    expect(screen.queryByText(/^Created project, /)).toBeNull()
    await user.click(more)
    expect(await screen.findByText(/^Created project, /)).toHaveTextContent('Dec 12')
  })

  it('shows eight visits on a phone, for the rest to stay near, then all of them', async () => {
    const daily = Array.from({ length: 11 }, (_, i) =>
      did('Completed task', `2026-12-${20 - i}T10:00:00`)
    )
    const { user } = miles({ [MILES]: { data: daily } })
    await user.click(await button('Show the 3 other visits'))
    expect(screen.queryByRole('button', { name: /other visits/ })).toBeNull()
  })

  it('does not hide a visit or two', async () => {
    miles()
    await button(/^Dec 13, /)
    expect(screen.queryByRole('button', { name: /other visit/ })).toBeNull()
  })
})
