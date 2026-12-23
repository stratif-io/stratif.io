import { afterEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { SchemaConfigBody } from '@/types'
import { useSchemaConfig, useUpdateConnection, useUpsertSchemaConfig } from '../useConnectionsData'

afterEach(() => vi.unstubAllGlobals())

const SCHEMA = { user_id_field: 'uid', events_table: 'events' } as SchemaConfigBody
const ANSWER = ['pivot-options', 'shop']

/** Runs a hook in an app that has already asked something of the connection. */
function use<T>(hook: () => T, server: (init?: RequestInit) => Promise<Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((_: string, init?: RequestInit) => server(init))
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(ANSWER, { dimensions: [] })
  client.setQueryData(['connections', 'shop', 'schema'], SCHEMA)
  const { result } = renderHook(hook, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
  return { result, isOutdated: () => client.getQueryState(ANSWER)?.isInvalidated }
}

const echo = async (init?: RequestInit) => Response.json(JSON.parse(String(init?.body)))

it('asks everything again once the columns have changed', async () => {
  const { result, isOutdated } = use(() => useUpsertSchemaConfig('shop'), echo)
  expect(isOutdated()).toBe(false)
  result.current.mutate({ ...SCHEMA, user_id_field: 'account' })
  await waitFor(() => expect(isOutdated()).toBe(true))
})

it('asks everything again once the credentials have changed', async () => {
  const { result, isOutdated } = use(() => useUpdateConnection('shop'), echo)
  result.current.mutate({ credentials: { host: 'new.example.com' } })
  await waitFor(() => expect(isOutdated()).toBe(true))
})

it('asks nothing again for a new name', async () => {
  const { result, isOutdated } = use(() => useUpdateConnection('shop'), echo)
  result.current.mutate({ name: 'Big shop' })
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(isOutdated()).toBe(false)
})

const useBoth = () => ({ schema: useSchemaConfig('shop'), save: useUpsertSchemaConfig('shop') })

it('shows a change to the other pages before the server has answered', async () => {
  const { result } = use(useBoth, () => new Promise(() => {}))
  result.current.save.mutate({ ...SCHEMA, user_id_field: 'account' })
  await waitFor(() => expect(result.current.schema.data?.user_id_field).toBe('account'))
})

it('comes back to what the server has when a change is refused', async () => {
  const { result } = use(useBoth, async (init) =>
    init?.method === 'PUT'
      ? Response.json({ detail: 'No' }, { status: 422 })
      : Response.json(SCHEMA)
  )
  result.current.save.mutate({ ...SCHEMA, user_id_field: 'account' })
  await waitFor(() => expect(result.current.save.isError).toBe(true))
  await waitFor(() => expect(result.current.schema.data?.user_id_field).toBe('uid'))
})
