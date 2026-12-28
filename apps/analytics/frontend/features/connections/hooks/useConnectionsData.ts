import { QUERY_STALE_TIME } from '@/lib/constants'
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import {
  createConnection,
  deleteConnection,
  fetchBrowse,
  fetchConnection,
  fetchConnectionCredentials,
  fetchConnectionTables,
  fetchConnections,
  fetchDiscovery,
  fetchFilterConfig,
  fetchSchemaConfig,
  fetchSchemaDetect,
  fetchSetupColumns,
  testConnection,
  updateConnection,
  upsertFilterConfig,
  upsertSchemaConfig,
} from '@/lib/api/queries'
import type {
  ConnectionCreate,
  ConnectionUpdate,
  FilterConfigBody,
  SchemaConfigBody,
} from '@/types'

/** Where we are among the tables of a warehouse. */
export interface Place {
  catalog?: string
  schema?: string
}

/** What the pages know was read with other settings: the next one asks again. */
const forgetAnswers = (client: QueryClient) =>
  client.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[0] !== 'connections',
    refetchType: 'none',
  })

export function useConnections() {
  return useQuery({
    queryKey: ['connections'],
    queryFn: () =>
      fetchConnections({
        meta: { cardName: 'Connection', querySnippet: 'connection list', auxiliary: true },
      }),
    staleTime: QUERY_STALE_TIME.default,
  })
}

export function useConnection(id: string) {
  return useQuery({
    queryKey: ['connections', id],
    queryFn: () =>
      fetchConnection(id, {
        meta: { cardName: 'Connection', querySnippet: 'connection details', auxiliary: true },
      }),
    enabled: !!id,
    staleTime: QUERY_STALE_TIME.default,
  })
}

export function useCreateConnection() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ConnectionCreate) => createConnection(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['connections'] }),
  })
}

export function useUpdateConnection(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ConnectionUpdate) => updateConnection(id, body),
    onSuccess: (_, { credentials }) => {
      qc.invalidateQueries({ queryKey: ['connections'], exact: true })
      qc.invalidateQueries({ queryKey: ['connections', id], exact: !credentials })
      if (credentials) forgetAnswers(qc)
    },
  })
}

export function useDeleteConnection() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteConnection(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['connections'] }),
  })
}

export function useTestConnection() {
  return useMutation({
    mutationFn: (id: string) =>
      testConnection(id, {
        meta: { cardName: 'Connection', querySnippet: 'testing connection', auxiliary: true },
      }),
  })
}

export type TestStatus = 'testing' | 'connected' | 'failed'

/** Whether a warehouse answers, and why it does not. New credentials are tested by themselves. */
export function useConnectionTest(id: string, isWanted = true) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['connections', id, 'test'],
    queryFn: () =>
      testConnection(id, {
        meta: { cardName: 'Connection', querySnippet: 'testing connection', auxiliary: true },
      }),
    enabled: isWanted,
    retry: false,
    staleTime: QUERY_STALE_TIME.never,
    gcTime: 0, // another visit is another test
  })
  // After a test that worked, `data` is still there when the next one fails.
  const isConnected = data?.ok && !error
  const status: TestStatus = isFetching ? 'testing' : isConnected ? 'connected' : 'failed'
  return { status, reason: error?.message ?? data?.error, test: () => void refetch() }
}

/** Saves settings that every page reads. They show the change without waiting for the server. */
function useSaveSettings<Body extends object, Saved>(
  key: QueryKey,
  send: (body: Body) => Promise<Saved>
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: send,
    onMutate: (body) => {
      qc.setQueryData(key, (known?: object | null) => ({ ...known, ...body }))
    },
    onSuccess: (saved) => {
      qc.setQueryData(key, saved)
      forgetAnswers(qc)
    },
    onError: () => qc.invalidateQueries({ queryKey: key }),
  })
}

const schemaConfig = (connId: string) =>
  queryOptions({
    queryKey: ['connections', connId, 'schema'],
    queryFn: () =>
      fetchSchemaConfig(connId, {
        meta: { cardName: 'Connection', querySnippet: 'schema config', auxiliary: true },
      }),
    retry: false,
    staleTime: QUERY_STALE_TIME.default,
  })

export function useSchemaConfig(connId: string) {
  return useQuery({ ...schemaConfig(connId), enabled: !!connId })
}

/** How long the overview waits for an answer, in milliseconds. The warehouse is not stopped. */
export function useTimeLimit(connId: string) {
  const client = useQueryClient()
  return async () => {
    const settings = await client.ensureQueryData(schemaConfig(connId)).catch(() => null)
    return (settings?.query_timeout_seconds ?? 10) * 1000
  }
}

export function useUpsertSchemaConfig(connId: string) {
  return useSaveSettings(['connections', connId, 'schema'], (body: SchemaConfigBody) =>
    upsertSchemaConfig(connId, body)
  )
}

export function useFilterConfig(connId: string) {
  return useQuery({
    queryKey: ['connections', connId, 'filters'],
    queryFn: () =>
      fetchFilterConfig(connId, {
        meta: { cardName: 'Connection', querySnippet: 'filter config', auxiliary: true },
      }),
    enabled: !!connId,
    retry: false,
    staleTime: QUERY_STALE_TIME.default,
  })
}

export function useUpsertFilterConfig(connId: string) {
  return useSaveSettings(['connections', connId, 'filters'], (body: FilterConfigBody) =>
    upsertFilterConfig(connId, body)
  )
}

export function useDetectSchema(connId: string) {
  return useMutation({
    mutationFn: (eventsTable?: string) => fetchSchemaDetect(connId, eventsTable),
  })
}

/** The columns that a setup can use. Other events have others: a setup that is saved asks again. */
export function useSetupColumns(connId: string, isShown: boolean) {
  return useQuery({
    queryKey: ['setup-columns', connId],
    queryFn: () =>
      fetchSetupColumns(connId, {
        meta: { cardName: 'Connection', querySnippet: 'reading the columns', auxiliary: true },
      }),
    enabled: isShown,
    retry: false,
    staleTime: QUERY_STALE_TIME.default,
  })
}

/** The events of a database, after these answers or for this query. */
export function useDiscovery(connId: string, asked: Parameters<typeof fetchDiscovery>[1]) {
  return useQuery({
    queryKey: ['connections', connId, 'discover', asked],
    queryFn: () =>
      fetchDiscovery(connId, asked, {
        meta: { cardName: 'Connection', querySnippet: 'looking for the events', auxiliary: true },
      }),
    enabled: !('query' in asked) || Boolean(asked.query),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: QUERY_STALE_TIME.default,
  })
}

export function useConnectionCredentials(connId: string) {
  return useQuery({
    queryKey: ['connections', connId, 'credentials'],
    queryFn: () =>
      fetchConnectionCredentials(connId, {
        meta: { cardName: 'Connection', querySnippet: 'credentials', auxiliary: true },
      }),
    enabled: !!connId,
    staleTime: QUERY_STALE_TIME.never,
  })
}

export function useConnectionTables(connId: string) {
  return useQuery({
    queryKey: ['connections', connId, 'tables'],
    queryFn: () =>
      fetchConnectionTables(connId, {
        meta: { cardName: 'Connection', querySnippet: 'loading tables', auxiliary: true },
      }),
    staleTime: QUERY_STALE_TIME.default,
    retry: false,
  })
}

/** What a catalog or a schema holds, or the whole warehouse. */
export function useBrowse(connId: string, { catalog, schema }: Place) {
  return useQuery({
    queryKey: ['browse', connId, catalog ?? '', schema ?? ''],
    queryFn: () =>
      fetchBrowse(connId, catalog, schema, {
        meta: { cardName: 'Connection', querySnippet: 'browsing tables', auxiliary: true },
      }),
    staleTime: QUERY_STALE_TIME.default,
    retry: false,
  })
}
