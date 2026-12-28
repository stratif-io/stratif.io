import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { openAt, type Answer } from '@/test/app'
import { useAppStore } from '@/stores'
import type { CustomProperty, Discovery, SchemaConfig } from '@/types'
import { ConnectionDetailPage } from '../../../ConnectionDetailPage'

vi.mock('react-router-dom', async (load) => ({
  ...(await load<typeof import('react-router-dom')>()),
  useBlocker: () => ({ state: 'unblocked' }),
}))
afterEach(() => vi.useRealTimers())

const SETTINGS = {
  user_id_field: 'user_id',
  timestamp_field: 'timestamp',
  event_name_field: 'event_name',
  events_table: '',
  events_query: 'SELECT session_id AS user_id FROM website_event',
  answers: { tool: ['Umami'], website: ['one'], counted: ['pages', 'events'] },
  custom_properties: [
    { id: 'p1', name: 'page', path: 'page', type: 'string', category: 'event' },
    { id: 'p2', name: 'utm_source', path: 'utm_source', type: 'string', category: 'marketing' },
  ],
  session_timeout_minutes: 30,
}
const property = (id: string, name: string, path: string): CustomProperty => ({
  id,
  name,
  path,
  type: 'string',
  category: 'event',
})
const UMAMI = {
  tool: 'Umami',
  questions: [
    {
      id: 'website',
      text: 'Which website do you want to follow?',
      options: [
        { value: 'one', label: 'shop.com', detail: '9,922 events' },
        { value: 'two', label: 'blog.com', detail: '12 events' },
      ],
      several: false,
      optional: false,
      answer: ['one'],
    },
    {
      id: 'counted',
      text: 'What counts as an event?',
      options: [
        { value: 'pages', label: 'Page views', detail: '4,224' },
        { value: 'events', label: 'Events that the site sends', detail: '2,500' },
        { value: 'repeats', label: 'Events that repeat a page view', detail: '3,198' },
      ],
      several: true,
      optional: false,
      answer: ['pages', 'events'],
    },
  ],
  settings: SETTINGS,
  filters: [{ ref: 'p1', field: '', label: 'Page', icon: '' }],
  preview: {
    events: 5200,
    people: 840,
    first: '2026-04-02T08:12:33',
    last: '2026-12-22T01:00:00',
    actions: [
      { name: '/pricing', events: 1250, people: 240 },
      { name: 'signed_up', events: 810, people: 150 },
    ],
    kinds: 77,
  },
  notes: ['A visitor gets a new identity each month.'],
} as Discovery

const DISCOVER = '/api/connections/shop/discover'
const SCHEMA = '/api/connections/shop/schema'
const answered = (id: string, answer: string[]): Discovery => ({
  ...UMAMI,
  questions: UMAMI.questions.map((one) => (one.id === id ? { ...one, answer } : one)),
})

/** The step of the events, for a connection that is set up like this. */
const open = (answers: Record<string, Answer> = {}, setup: object | null = null) =>
  openAt(
    '/connections/shop/events',
    <Routes>
      <Route path="/connections/:id/:tab?" element={<ConnectionDetailPage />} />
      <Route path="*" element={null} />
    </Routes>,
    {
      '/api/connections/shop': { id: 'shop', name: 'Shop', db_type: 'postgresql' },
      '/api/connections/shop/test': { ok: true, db_type: 'postgresql' },
      '/api/connections/shop/filters': { filter_fields: [] },
      '/api/connections/shop/browse': {
        items: [{ name: 'orders', full_name: 'main.orders', kind: 'table' }],
      },
      [SCHEMA]: (_, sent) => (sent ?? setup) as object,
      [DISCOVER]: UMAMI,
      ...answers,
    }
  )

const heading = (name: string) => screen.findByRole('heading', { level: 2, name })
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const box = (name: RegExp) => screen.findByRole('checkbox', { name })

it('looks for the events by itself', async () => {
  const { sent } = open()
  expect(await heading('This is Umami')).toBeInTheDocument()
  expect(
    screen.getByText(/5,200 events by 840 people, between Apr 2 and Dec 22/)
  ).toBeInTheDocument()
  expect(sent(DISCOVER)).toEqual([{ answers: {} }])
})

it('shows what is most common, and how much more there is', async () => {
  open()
  const most = within(await screen.findByRole('region', { name: 'The most common events' }))
  expect(most.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    '/pricing1,250',
    'signed_up810',
  ])
  expect(most.getByText('and 75 more')).toBeInTheDocument()
})

it('says what the events say, and what to know about them', async () => {
  open()
  await heading('This is Umami')
  expect(screen.getByText('page and utm_source')).toBeInTheDocument()
  expect(screen.getByText('A visitor gets a new identity each month.')).toBeInTheDocument()
})

it('is ready to use', async () => {
  const { user, path, sent } = open()
  await user.click(await button('Use this setup'))
  await waitFor(() => expect(path()).toBe('/dashboard'))
  expect(sent(SCHEMA)).toEqual([expect.objectContaining(SETTINGS)])
  expect(sent('/api/connections/shop/filters')).toEqual([{ filter_fields: UMAMI.filters }])
})

it('opens the pages on the whole history, whatever they showed before', async () => {
  const { user, path, words } = open()
  useAppStore.setState({ dateRange: { from: new Date(2024, 3, 1), to: new Date(2024, 3, 30) } })
  await user.click(await button('Use this setup'))
  await waitFor(() => expect(path()).toBe('/dashboard'))
  expect(words()).toEqual({ conn: 'shop', period: 'all', per: 'month' })
})

it('says why the setup could not be saved', async () => {
  const { user, path } = open({
    [SCHEMA]: (_, sent) => {
      if (sent) throw new Error('The disk is full')
      return null
    },
  })
  await user.click(await button('Use this setup'))
  expect(await screen.findByRole('alert')).toHaveTextContent('The disk is full')
  expect(path()).toBe('/connections/shop/events')
})

it('looks again when an answer changes', async () => {
  const { user, sent } = open()
  await user.click(await button('Which website do you want to follow?: shop.com'))
  await user.click(await screen.findByRole('option', { name: /blog.com/ }))
  await waitFor(() => expect(sent(DISCOVER)[0]).toEqual({ answers: { website: ['two'] } }))
})

it('takes several answers to some questions', async () => {
  const { user, sent } = open()
  await user.click(await box(/Events that the site sends/))
  await waitFor(() => expect(sent(DISCOVER)[0]).toEqual({ answers: { counted: ['pages'] } }))
})

it('keeps the last answer', async () => {
  open({ [DISCOVER]: answered('counted', ['pages']) })
  expect(await box(/Page views/)).toBeDisabled()
})

it('takes nothing for an answer, where it is one', async () => {
  const optional = answered('counted', ['pages'])
  optional.questions[1].optional = true
  const { user, sent } = open({ [DISCOVER]: optional })
  await user.click(await box(/Page views/))
  await waitFor(() => expect(sent(DISCOVER)[0]).toEqual({ answers: { counted: [] } }))
})

it('says a question that has a single answer', async () => {
  const alone = answered('website', ['one'])
  alone.questions[0].options.pop()
  open({ [DISCOVER]: alone })
  await heading('This is Umami')
  expect(screen.getByText('shop.com')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /shop.com/ })).not.toBeInTheDocument()
})

it('offers a guess for a database that it does not know', async () => {
  open({ [DISCOVER]: { ...UMAMI, tool: null } })
  expect(await screen.findByText(/It is a guess: change what is wrong/)).toBeInTheDocument()
  expect(await heading('Your events')).toBeInTheDocument()
})

it('starts from the answers that were saved', async () => {
  const { sent } = open({}, SETTINGS)
  await heading('This is Umami')
  expect(sent(DISCOVER)).toEqual([{ answers: SETTINGS.answers }])
})

it('goes on when nothing has changed', async () => {
  const { user, path } = open({}, SETTINGS)
  expect(await screen.findByText(/It is the setup in use/)).toBeInTheDocument()
  await user.click(await button('Next'))
  expect(path()).toBe('/connections/shop/fieldmap')
  expect(screen.queryByRole('button', { name: 'Use this setup' })).not.toBeInTheDocument()
})

it('says why it found nothing, and leaves the choice of a table', async () => {
  const { user, path, sent } = open({
    [DISCOVER]: () => {
      throw new Error('No events were found')
    },
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('No events were found')
  await user.click(await button('Choose a table'))
  await user.click(await button('orders'))
  await user.click(await button('Confirm table'))
  await waitFor(() => expect(path()).toBe('/connections/shop/fieldmap'))
  expect(sent(SCHEMA)).toEqual([expect.objectContaining({ events_table: 'main.orders' })])
})

it('leaves the columns of a query behind when a table is chosen', async () => {
  const { user, sent } = open({}, { ...SETTINGS, session_timeout_minutes: 45 })
  await user.click(await button('Choose a table'))
  await user.click(await button('orders'))
  await user.click(await button('Confirm table'))
  await waitFor(() =>
    expect(sent(SCHEMA)).toEqual([
      expect.objectContaining({
        user_id_field: '',
        timestamp_field: '',
        event_name_field: '',
        events_table: 'main.orders',
        events_query: '',
        custom_properties: [],
        session_timeout_minutes: 45,
      }),
    ])
  )
})

it('keeps the columns of a table when another table is chosen', async () => {
  const { user, sent } = open({}, { ...SETTINGS, events_table: 'main.events', events_query: '' })
  await user.click(await button('orders'))
  await user.click(await button('Confirm table'))
  await waitFor(() =>
    expect(sent(SCHEMA)).toEqual([
      expect.objectContaining({
        ...SETTINGS,
        answers: {},
        events_table: 'main.orders',
        events_query: '',
      }),
    ])
  )
})

it('goes back to the search from the tables', async () => {
  const { user } = open({}, { ...SETTINGS, events_table: 'main.orders', events_query: '' })
  await heading('Select the events table')
  await user.click(await button('Search the whole database'))
  expect(await heading('This is Umami')).toBeInTheDocument()
})

it('takes a query written by hand', async () => {
  const written = { ...UMAMI, tool: null, questions: [], notes: [] }
  const { user, path, sent } = open({
    [DISCOVER]: (_, sent) => {
      const { query } = sent as { query?: string }
      return query
        ? { ...written, settings: { ...SETTINGS, events_query: query, answers: {} } }
        : UMAMI
    },
  })
  await user.click(await button('Edit the query'))
  await heading('The query of your events')
  const query = screen.getByRole('textbox', { name: 'Query' })
  expect(query).toHaveValue(SETTINGS.events_query)
  await user.type(query, ' LIMIT 9')
  expect(screen.queryByRole('button', { name: 'Use this setup' })).not.toBeInTheDocument()
  await user.click(await button('Read the query'))
  await user.click(await button('Use this setup'))
  await waitFor(() => expect(path()).toBe('/dashboard'))
  expect(sent(SCHEMA)).toEqual([
    expect.objectContaining({ events_query: `${SETTINGS.events_query} LIMIT 9`, answers: {} }),
  ])
})

it('opens on the query when it was written by hand', async () => {
  const { sent } = open({}, { ...SETTINGS, answers: {} })
  await heading('The query of your events')
  expect(await button('Next')).toBeInTheDocument()
  expect(sent(DISCOVER)).toEqual([{ query: SETTINGS.events_query }])
})

describe('a query written by hand', () => {
  const MINE = { ...SETTINGS, events_query: 'SELECT mine', answers: {} }
  const question = () => screen.findByRole('dialog', { name: 'Replace your query?' })

  it('is not replaced by what is found without a question', async () => {
    const { user, path, sent } = open({}, MINE)
    await user.click(await button('Search the whole database'))
    await user.click(await button('Use this setup'))
    await question()
    await user.click(await button('Keep my query'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(sent(SCHEMA)).toEqual([])
    await user.click(await button('Use this setup'))
    await user.click(await button('Replace it'))
    await waitFor(() => expect(path()).toBe('/dashboard'))
    expect(sent(SCHEMA)).toEqual([expect.objectContaining(SETTINGS)])
  })

  it('is not replaced by a table without a question', async () => {
    const { user, sent } = open({}, MINE)
    await user.click(await button('Choose a table'))
    await user.click(await button('orders'))
    await user.click(await button('Confirm table'))
    await question()
    expect(sent(SCHEMA)).toEqual([])
  })

  it('can be copied before it is lost', async () => {
    const { user } = open({}, MINE)
    await user.click(await button('Search the whole database'))
    await user.click(await button('Use this setup'))
    await user.click(await button('Copy my query'))
    expect(await button('Copied')).toBeVisible()
    await user.click(await button('Keep my query'))
    await user.click(await button('Edit the query'))
    const query = screen.getByRole('textbox', { name: 'Query' })
    await user.clear(query)
    await user.paste()
    expect(query).toHaveValue('SELECT mine')
  })

  it('is not said to be copied when the browser refuses', async () => {
    const { user } = open({}, MINE)
    // eslint-disable-next-line no-restricted-properties
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Not allowed'))
    await user.click(await button('Search the whole database'))
    await user.click(await button('Use this setup'))
    await user.click(await button('Copy my query'))
    expect(await button('Your browser did not copy it')).toBeVisible()
  })
})

it('reads the same query again after a failure', async () => {
  let isDown = true
  const { user } = open(
    {
      [DISCOVER]: () => {
        if (isDown) throw new Error('Too slow')
        return UMAMI
      },
    },
    { ...SETTINGS, answers: {} }
  )
  expect(await screen.findByRole('alert')).toHaveTextContent('Too slow')
  isDown = false
  await user.click(await button('Read the query'))
  expect(await button('Next')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('keeps the words of a property that is already known', async () => {
  const renamed = { ...SETTINGS.custom_properties[0], name: 'screen', category: 'device' }
  const { user, sent } = open(
    { [DISCOVER]: { ...UMAMI, settings: { ...SETTINGS, events_query: 'SELECT 2' } } },
    { ...SETTINGS, custom_properties: [renamed] }
  )
  await user.click(await button('Use this setup'))
  await waitFor(() =>
    expect(sent(SCHEMA)).toEqual([
      expect.objectContaining({ custom_properties: [renamed, SETTINGS.custom_properties[1]] }),
    ])
  )
})

describe('a property that the search does not see', () => {
  const plan = property('p1', 'plan', 'properties.plan')
  const search = (found: CustomProperty[], mine: CustomProperty[]) =>
    open(
      { [DISCOVER]: { ...UMAMI, settings: { ...SETTINGS, custom_properties: found } } },
      { ...SETTINGS, events_query: 'SELECT 2', custom_properties: mine }
    )
  const said = async () => screen.findByRole('region', { name: 'What each one says' })
  const saved = async (sent: (address: string) => unknown[]) => {
    await waitFor(() => expect(sent(SCHEMA)).toHaveLength(1))
    return (sent(SCHEMA)[0] as SchemaConfig).custom_properties
  }

  it('stays when its column is still there: few events may have it', async () => {
    const promo = property('mine', 'promo code', 'properties.promo_code')
    const { user, sent } = search([plan], [promo])
    expect(await said()).toHaveTextContent('plan and promo code')
    await user.click(await button('Use this setup'))
    expect(await saved(sent)).toEqual([plan, promo])
  })

  it('is said to go when no column has its name any more', async () => {
    const city = property('mine', 'city', 'city')
    const [country, moved] = [property('c1', 'country', 'geo'), property('c2', 'country', 'land')]
    const { user, sent } = search([plan, moved], [plan, city, country])
    expect(
      await screen.findByText('You will lose city: this setup does not have it.')
    ).toBeVisible()
    await user.click(await button('Use this setup'))
    expect(await saved(sent)).toEqual([plan, moved])
  })

  it('is not there twice when somebody had written it by hand', async () => {
    const mine = property('mine', 'offer', 'properties.plan')
    const { user, sent } = search([plan], [mine])
    await user.click(await button('Use this setup'))
    expect(await saved(sent)).toEqual([mine])
  })
})
