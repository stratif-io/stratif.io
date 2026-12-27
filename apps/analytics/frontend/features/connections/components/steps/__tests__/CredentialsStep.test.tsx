import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import type { Connection } from '@/types'
import { openPage, type Answer } from '@/test/app'
import { CredentialsStep } from '../CredentialsStep'

afterEach(() => vi.useRealTimers())

const SHOP = { id: 'shop', name: 'Shop', db_type: 'postgresql' } as Connection
const TESTS = '/api/connections/shop/test'

function open(answers?: Record<string, Answer>) {
  const onNext = vi.fn()
  const page = openPage(<CredentialsStep connection={SHOP} onNext={onNext} />, '/connections', {
    '/api/connections/shop': SHOP,
    '/api/connections/shop/credentials': {
      fields: { host: 'db.example.com', port: 5432, password: null },
    },
    [TESTS]: { ok: true, db_type: 'postgresql' },
    ...answers,
  })
  return { ...page, onNext, saved: () => page.sent('/api/connections/shop') }
}

const state = () => screen.getByTestId('credentials-test-state')
const next = () => screen.getByRole('button', { name: 'Next' })
const isConnected = () => waitFor(() => expect(state()).toHaveTextContent('Connected'))

it('tests the connection when it opens, then lets go on', async () => {
  const { user, onNext, asked } = open()
  expect(state()).toHaveTextContent('Testing connection…')
  expect(next()).toBeDisabled()

  await isConnected()
  expect(asked(TESTS)).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Re-test' })).not.toBeInTheDocument()
  await user.click(next())
  expect(onNext).toHaveBeenCalled()
})

it('says why the database does not answer, and tests again', async () => {
  let isUp = false
  const { user } = open({
    [TESTS]: () => {
      if (!isUp) throw new Error('password authentication failed')
      return { ok: true }
    },
  })
  await waitFor(() => expect(state()).toHaveTextContent('Connection failed'))
  expect(state()).toHaveTextContent('password authentication failed')
  expect(next()).toBeDisabled()

  isUp = true
  await user.click(screen.getByRole('button', { name: 'Re-test' }))
  await isConnected()
})

it('saves what was typed, once the typing stops, then tests again', async () => {
  const { user, saved, asked } = open()
  await isConnected()
  await user.type(screen.getByLabelText('User'), 'reader')
  expect(saved()).toEqual([])
  await waitFor(() => expect(saved()).toEqual([{ credentials: { user: 'reader' } }]))
  await waitFor(() => expect(asked(TESTS)).toHaveLength(2))
  expect(await screen.findByTestId('save-status')).toHaveTextContent('Saved')
})

it('says that a new address does not answer, after one that did', async () => {
  let isUp = true
  const { user } = open({
    [TESTS]: () => {
      if (!isUp) throw new Error('could not translate host name')
      return { ok: true }
    },
  })
  await isConnected()
  isUp = false
  await user.type(screen.getByLabelText('Host'), 'nowhere')
  await waitFor(() => expect(state()).toHaveTextContent('Connection failed'))
  expect(state()).toHaveTextContent('could not translate host name')
  expect(next()).toBeDisabled()
})

it('saves at once what was typed when the page is left', async () => {
  const { user, close, saved } = open()
  await isConnected()
  await user.type(screen.getByLabelText('Password'), 'secret')
  close()
  await waitFor(() => expect(saved()).toEqual([{ credentials: { password: 'secret' } }]))
})

it('gives the connection another name', async () => {
  const { user, saved } = open()
  await isConnected()
  const name = screen.getByLabelText('Connection name')
  expect(name).toHaveValue('Shop')
  await user.clear(name)
  await user.type(name, 'Big shop')
  await waitFor(() => expect(saved()).toEqual([{ name: 'Big shop' }]))
})

it('saves nothing when nothing has changed', async () => {
  const { user, close, saved } = open()
  await isConnected()
  const name = screen.getByLabelText('Connection name')
  await user.type(name, '!')
  await user.type(name, '{Backspace}')
  close()
  expect(saved()).toEqual([])
})

it('says why a change could not be saved', async () => {
  const { user } = open({ '/api/connections/shop': undefined as unknown as Answer })
  await isConnected()
  await user.type(screen.getByLabelText('User'), 'reader')
  expect(await screen.findByRole('alert')).toHaveTextContent('No answer for /api/connections/shop')
})
