import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { useAppStore } from '@/stores'
import { openAt, type Answer } from '@/test/app'
import { ConnectionDetailPage } from '../ConnectionDetailPage'

// It needs the router of the app. The dialog that it opens has its own tests.
vi.mock('react-router-dom', async (load) => ({
  ...(await load<typeof import('react-router-dom')>()),
  useBlocker: () => ({ state: 'unblocked' }),
}))
afterEach(() => vi.useRealTimers())

const SCHEMA = {
  user_id_field: 'uid',
  event_name_field: 'event',
  timestamp_field: 'at',
  events_table: 'main.events',
  custom_properties: [{ id: 'p1', name: 'plan', path: 'traits.plan', type: 'string' }],
  session_timeout_minutes: 45,
  resurrection_window_days: 60,
  power_user_threshold_days: 6,
  query_timeout_seconds: 90,
  max_concurrent_queries: 2,
  email_field: 'traits.email',
}

const open = (step: string, answers?: Record<string, Answer>) =>
  openAt(
    `/connections/shop${step}`,
    <Routes>
      <Route path="/connections/:id/:tab?" element={<ConnectionDetailPage />} />
      <Route path="*" element={null} />
    </Routes>,
    {
      '/api/connections/shop': { id: 'shop', name: 'Shop', db_type: 'postgresql' },
      '/api/connections/shop/test': { ok: true, db_type: 'postgresql' },
      '/api/connections/shop/schema': SCHEMA,
      '/api/connections/shop/filters': { filter_fields: [] },
      '/api/connections/shop/credentials': { fields: { host: 'db.example.com' } },
      '/api/connections/shop/tables': { tables: [] },
      '/api/connections/shop/discover': () => new Promise<never>(() => {}),
      '/api/connections/shop/browse': {
        items: [{ name: 'orders', full_name: 'main.orders', kind: 'table' }],
      },
      ...answers,
    }
  )

/** What the server answers, one time after the other. */
const inTurn =
  (...says: (() => object)[]) =>
  () =>
    (says.length > 1 ? says.shift()! : says[0])()
const refuse = () => {
  throw new Error('The disk is full')
}

const heading = (name: string) => screen.findByRole('heading', { level: 2, name })
const status = () => screen.getByTestId('conn-status')

it('is titled with the name of the connection', async () => {
  open('')
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Shop')
  expect(screen.getByText('PostgreSQL')).toBeInTheDocument()
})

it.each([
  ['the credentials, when nothing else is known', null, 'Credentials'],
  ['the events, when they are missing', { ...SCHEMA, events_table: '' }, 'Your events'],
  ['the columns otherwise', SCHEMA, 'Field map'],
])('opens %s', async (_, schema, name) => {
  open('', { '/api/connections/shop/schema': () => schema as object })
  expect(await heading(name)).toBeInTheDocument()
})

it('opens the step of the address', async () => {
  open('/advanced')
  expect(await heading('Advanced options')).toBeInTheDocument()
  expect(screen.getByTestId('step-nav-advanced')).toHaveAttribute('aria-current', 'step')
})

it('goes from step to step', async () => {
  const { user, path } = open('/advanced')
  await heading('Advanced options')
  await user.click(screen.getByTestId('step-nav-credentials'))
  expect(await heading('Credentials')).toBeInTheDocument()
  expect(path()).toBe('/connections/shop/credentials')
})

it('says which steps are done', async () => {
  open('', { '/api/connections/shop/schema': { ...SCHEMA, timestamp_field: '' } })
  await heading('Field map')
  const steps = within(screen.getByRole('navigation', { name: 'Setup steps' })).getAllByRole(
    'button'
  )
  expect(steps.map((step) => step.dataset.completed)).toEqual(['true', 'true', 'false', 'false'])
})

it('becomes the connection that the pages ask', async () => {
  open('')
  await heading('Field map')
  expect(useAppStore.getState().activeConnectionId).toBe('shop')
})

it('tells whether the database answers', async () => {
  open('/fieldmap')
  await heading('Field map')
  await waitFor(() => expect(status()).toHaveTextContent('Connected'))
})

it('tells that the database does not answer', async () => {
  open('/fieldmap', { '/api/connections/shop/test': undefined as unknown as Answer })
  await heading('Field map')
  await waitFor(() => expect(status()).toHaveTextContent('Failed'))
})

it('changes the table, and keeps the other settings', async () => {
  const { user, path, sent } = open('/events')
  await user.click(await screen.findByRole('button', { name: 'orders' }))
  await user.click(screen.getByRole('button', { name: /confirm table/i }))
  await waitFor(() => expect(path()).toBe('/connections/shop/fieldmap'))
  expect(sent('/api/connections/shop/schema')).toEqual([
    expect.objectContaining({
      ...SCHEMA,
      custom_properties: [expect.objectContaining(SCHEMA.custom_properties[0])],
      events_table: 'main.orders',
      events_query: '',
      answers: {},
    }),
  ])
})

it('says why the table could not be changed', async () => {
  const { user, path } = open('/events', {
    '/api/connections/shop/schema': inTurn(() => SCHEMA, refuse),
  })
  await user.click(await screen.findByRole('button', { name: 'orders' }))
  await user.click(screen.getByRole('button', { name: /confirm table/i }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The disk is full')
  expect(path()).toBe('/connections/shop/events')
})

it('sends a refused filter again', async () => {
  const filters = () => ({ filter_fields: [] })
  const { user, sent } = open('/fieldmap', {
    '/api/connections/shop/filters': inTurn(filters, refuse, filters),
  })
  await user.click(await screen.findByRole('switch', { name: 'Filter on User ID' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The disk is full')
  await user.click(screen.getByRole('button', { name: /retry/i }))
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  const change = { filter_fields: [expect.objectContaining({ label: 'User ID' })] }
  expect(sent('/api/connections/shop/filters')).toEqual([change, change])
})

it('sends a refused option again', async () => {
  const { user, sent } = open('/advanced', {
    '/api/connections/shop/schema': inTurn(
      () => SCHEMA,
      refuse,
      () => SCHEMA
    ),
  })
  await user.type(await screen.findByLabelText('Max concurrent queries'), '0')
  expect(await screen.findByRole('alert')).toHaveTextContent('The disk is full')
  await user.click(screen.getByRole('button', { name: /retry/i }))
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  const change = expect.objectContaining({ max_concurrent_queries: 20 })
  expect(sent('/api/connections/shop/schema')).toEqual([change, change])
})

it('keeps a change of the last second when another step opens', async () => {
  const { user, sent } = open('/advanced')
  await heading('Advanced options')
  const field = screen.getByLabelText(/max concurrent queries/i)
  await waitFor(() => expect(field).toHaveValue(2))
  await user.clear(field)
  await user.type(field, '7')
  await user.click(screen.getByTestId('step-nav-fieldmap'))
  await heading('Field map')
  await user.click(screen.getByTestId('step-nav-advanced'))
  expect(await screen.findByLabelText(/max concurrent queries/i)).toHaveValue(7)
  await waitFor(() =>
    expect(sent('/api/connections/shop/schema')).toEqual([
      expect.objectContaining({ max_concurrent_queries: 7, user_id_field: 'uid' }),
    ])
  )
})

it('keeps the query of the events when an option changes', async () => {
  const query = { events_table: '', events_query: 'SELECT 1', answers: { website: ['one'] } }
  const { user, sent } = open('/advanced', {
    '/api/connections/shop/schema': { ...SCHEMA, ...query },
  })
  await user.type(await screen.findByLabelText('Max concurrent queries'), '0')
  await user.click(screen.getByTestId('step-nav-fieldmap'))
  await waitFor(() =>
    expect(sent('/api/connections/shop/schema')).toEqual([expect.objectContaining(query)])
  )
})

it.each([
  ['Done', 'button', /^done/i, '/advanced'],
  ['the way back', 'link', 'Connections', '/fieldmap'],
])('goes back to the list with %s', async (_, role, name, step) => {
  const { user, path } = open(step)
  await user.click(await screen.findByRole(role, { name }))
  expect(path()).toBe('/connections')
})

it('says that a connection is not there', async () => {
  const { user, path } = open('', { '/api/connections/shop': undefined as unknown as Answer })
  expect(await screen.findByRole('alert')).toHaveTextContent('No answer for /api/connections/shop')
  await user.click(screen.getByRole('button', { name: 'Back to connections' }))
  expect(path()).toBe('/connections')
})

it('says which columns the events do not have, until another one is chosen', async () => {
  const { user } = open('/fieldmap', {
    '/api/connections/shop/schema/columns': { columns: ['uid', 'event', 'at', 'plan'] },
  })
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Your events have no columns called “traits.plan” and “traits.email”.'
  )
  await user.click(screen.getByRole('button', { name: 'Column of plan: traits.plan' }))
  await user.click(await screen.findByRole('option', { name: 'plan' }))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Your events have no column called “traits.email”.'
  )
  expect(screen.getByRole('button', { name: 'Column of plan: plan' })).toBeInTheDocument()
})
