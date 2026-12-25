import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { openPage, type Answer } from '@/test/app'
import { NewConnectionPage } from '../NewConnectionPage'

afterEach(() => vi.useRealTimers())

const open = (answers?: Record<string, Answer>) =>
  openPage(<NewConnectionPage />, '/connections/new', {
    '/api/connections': { id: 'new', name: 'Shop', db_type: 'duckdb' },
    '/api/connections/new/test': { ok: true, db_type: 'duckdb' },
    ...answers,
  })

type Page = ReturnType<typeof open>
const type = (user: Page['user'], label: string, text: string) =>
  user.type(screen.getByLabelText(label), text)
const create = (user: Page['user']) =>
  user.click(screen.getByRole('button', { name: 'Create connection' }))

async function choose(user: Page['user'], engine: string) {
  screen.getByRole('combobox', { name: 'Database type' }).focus()
  await user.keyboard('{Enter}')
  await user.click(await screen.findByRole('option', { name: engine }))
}

it('asks for what is missing, and creates nothing without it', async () => {
  const { user, sent } = open()
  await type(user, 'Connection name', '  ')
  await create(user)
  expect(screen.getByLabelText('Connection name')).toBeInvalid()
  expect(screen.getByLabelText('File path or S3 path')).toBeInvalid()
  expect(sent('/api/connections')).toEqual([])
})

it('can do without a password and a port', async () => {
  const { user } = open()
  await choose(user, 'PostgreSQL')
  expect(screen.getByLabelText('Host')).toBeInvalid()
  expect(screen.getByLabelText('Port')).toBeValid()
  expect(screen.getByLabelText('Password')).toBeValid()
})

it('creates a connection, then looks for its events', async () => {
  const { user, sent, path } = open()
  await type(user, 'Connection name', 'Shop')
  await type(user, 'File path or S3 path', '/data/shop.duckdb')
  await create(user)
  await waitFor(() => expect(path()).toBe('/connections/new/events'))
  expect(sent('/api/connections')).toEqual([
    { name: 'Shop', db_type: 'duckdb', credentials: { file_path: '/data/shop.duckdb' } },
  ])
})

it('goes back to the credentials of a database that does not answer', async () => {
  const { user, path } = open({ '/api/connections/new/test': undefined as unknown as Answer })
  await type(user, 'Connection name', 'Shop')
  await type(user, 'File path or S3 path', '/data/shop.duckdb')
  await create(user)
  await waitFor(() => expect(path()).toBe('/connections/new/credentials'))
})

it('asks for what each database needs', async () => {
  const { user, sent } = open()
  await choose(user, 'PostgreSQL')
  await type(user, 'Connection name', 'Shop')
  await type(user, 'Host', 'db.example.com')
  await type(user, 'Database', 'shop')
  await type(user, 'User', 'reader')
  await type(user, 'Password', 'secret')
  await create(user)
  await waitFor(() => expect(sent('/api/connections')).toHaveLength(1))
  expect(sent('/api/connections')[0]).toEqual({
    name: 'Shop',
    db_type: 'postgresql',
    credentials: {
      host: 'db.example.com',
      port: 5432,
      database: 'shop',
      user: 'reader',
      password: 'secret',
    },
  })
})

it('says why a connection could not be created', async () => {
  const { user, path } = open({ '/api/connections': undefined as unknown as Answer })
  await type(user, 'Connection name', 'Shop')
  await type(user, 'File path or S3 path', '/data/shop.duckdb')
  await create(user)
  expect(await screen.findByRole('alert')).toHaveTextContent('No answer for /api/connections')
  expect(path()).toBe('/connections/new')
})

it.each([
  ['link', 'Connections'],
  ['button', 'Cancel'],
])('goes back to the list with the %s “%s”', async (role, name) => {
  const { user, path } = open()
  await user.click(screen.getByRole(role, { name }))
  expect(path()).toBe('/connections')
})
