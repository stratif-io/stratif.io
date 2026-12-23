import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { openPage, type Answer } from '@/test/app'
import { ConnectionsPage } from '../ConnectionsPage'

afterEach(() => vi.useRealTimers())

const WAREHOUSE = {
  id: 'one',
  name: 'Product warehouse',
  db_type: 'duckdb',
  created_at: '2026-12-01T09:00:00Z',
}
const REPLICA = {
  id: 'two',
  name: 'Replica',
  db_type: 'postgresql',
  created_at: '2026-11-15T09:00:00Z',
}

const open = (answers?: Record<string, Answer>) =>
  openPage(<ConnectionsPage />, '/connections', {
    '/api/connections': [WAREHOUSE, REPLICA],
    ...answers,
  })

const row = async (name: string) => within((await screen.findByText(name)).closest('li')!)

it('lists the connections, each with its database and its date', async () => {
  open()
  const rows = await screen.findAllByRole('listitem')
  expect(rows.map((row) => row.querySelector('div')?.textContent)).toEqual([
    'Product warehouseDuckDB, added on Dec 1, 2026',
    'ReplicaPostgreSQL, added on Nov 15, 2026',
  ])
})

it('opens the settings of a connection', async () => {
  const { user, path } = open()
  await user.click(await screen.findByRole('link', { name: 'Replica' }))
  expect(path()).toBe('/connections/two')
})

it('says that a database answers', async () => {
  const { user } = open({ '/api/connections/one/test': { ok: true, db_type: 'duckdb' } })
  const { getByRole } = await row('Product warehouse')
  await user.click(getByRole('button', { name: 'Test connection' }))
  await waitFor(() => expect(getByRole('status')).toHaveTextContent('Connected'))
})

it('says why a database does not answer', async () => {
  const { user } = open()
  const { getByRole } = await row('Replica')
  await user.click(getByRole('button', { name: 'Test connection' }))
  await waitFor(() =>
    expect(getByRole('status')).toHaveTextContent('Failed: No answer for /api/connections/two/test')
  )
})

it('asks before it deletes a connection', async () => {
  let connections = [WAREHOUSE, REPLICA]
  const { user, asked } = open({
    '/api/connections': () => connections,
    '/api/connections/two': () => {
      connections = [WAREHOUSE]
      return {}
    },
  })
  const { getByRole } = await row('Replica')
  await user.click(getByRole('button', { name: 'Delete connection' }))
  const dialog = within(await screen.findByRole('dialog', { name: 'Delete connection?' }))
  expect(dialog.getByText(/“Replica” will be permanently removed/)).toBeInTheDocument()
  expect(asked('/api/connections/two')).toHaveLength(0)

  await user.click(dialog.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(screen.queryByText('Replica')).not.toBeInTheDocument())
  expect(asked('/api/connections/two')).toHaveLength(1)
})

it('keeps a connection when the answer is no', async () => {
  const { user, asked } = open()
  const { getByRole } = await row('Replica')
  await user.click(getByRole('button', { name: 'Delete connection' }))
  await user.click(await screen.findByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(asked('/api/connections/two')).toHaveLength(0)
})

it('says why a connection could not be deleted', async () => {
  const { user } = open()
  const { getByRole } = await row('Replica')
  await user.click(getByRole('button', { name: 'Delete connection' }))
  const dialog = within(await screen.findByRole('dialog'))
  await user.click(dialog.getByRole('button', { name: 'Delete' }))
  expect(await dialog.findByRole('alert')).toHaveTextContent('No answer for /api/connections/two')
})

it('adds a connection', async () => {
  const { user, path } = open()
  await user.click(await screen.findByRole('button', { name: 'Add connection' }))
  expect(path()).toBe('/connections/new')
})

it('starts with the first screen of the app when there is none', async () => {
  const { user, path } = open({ '/api/connections': [] })
  expect(await screen.findByRole('heading', { name: 'Where are your events?' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Add connection' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Connect a database' }))
  expect(path()).toBe('/connections/new')
})

it('says why there is no list', async () => {
  open({ '/api/connections': undefined as unknown as Answer })
  expect(await screen.findByRole('alert')).toHaveTextContent('No answer for /api/connections')
})
