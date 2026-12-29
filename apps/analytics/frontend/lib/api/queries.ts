import { randomId } from '@stratif-io/design-system'
import {
  Analysis,
  AnalysisAnswer,
  RawEventsResponse,
  UserEventsResponse,
  UserListResponse,
  RetentionResponse,
  PathAnalysisResponse,
  PathFunnelResponse,
  PivotOptionsResponse,
  PivotResponse,
  Connection,
  ConnectionCreate,
  ConnectionUpdate,
  SchemaConfig,
  SchemaConfigBody,
  FilterConfig,
  FilterConfigBody,
  SchemaDetectResponse,
  Answers,
  Found,
  Discovery,
  TablesResponse,
  MissionControlMetricResponse,
  MissionControlTrendResponse,
  EventColumn,
  QueryStudioResponse,
  Stitch,
  Story,
  Loyalty,
  Reference,
  ThreadLine,
} from '@/types'
import { fetchWithSemaphore, type TaskOpts } from './semaphore'
import { useAppStore } from '@/stores'

const API_URL = import.meta.env.VITE_API_URL || ''

const headers: HeadersInit = {
  'Content-Type': 'application/json',
}

/** The warehouse is not there, and says why: no other question will have an answer. */
export class NoWarehouse extends Error {}

/** Nobody said where the events of this connection are. */
export class NoSetup extends Error {}

const NOT_THERE = 'stratif.io could not reach its server.'
/** Each browser has its own words for a server that is not there. */
const notThere = (error: unknown) => {
  throw error instanceof TypeError ? new Error(NOT_THERE) : error
}

async function fetchApi<T>(
  endpoint: string,
  options?: RequestInit,
  taskOpts?: TaskOpts
): Promise<T> {
  // Pre-generate a stable task ID so we can attach the API-returned SQL to the history entry.
  const taskId = taskOpts?.meta ? randomId() : undefined
  const address = options?.method ? undefined : endpoint
  const opts: TaskOpts | undefined = taskId
    ? { ...taskOpts, meta: { ...taskOpts!.meta!, id: taskId, address } }
    : taskOpts

  const response = await fetchWithSemaphore(
    `${API_URL}${endpoint}`,
    {
      ...options,
      credentials: 'include',
      headers: { ...headers, ...options?.headers },
    },
    opts
  ).catch(notThere)

  // The request came back, but the query did not work: the log says so.
  const logFailure = () => taskId && useAppStore.getState().markQueryFinish(taskId, 'failed')
  if (!response.ok) logFailure()

  if (response.status === 503) {
    const { detail } = await response.json().catch(() => ({}))
    // Without its reason, it is what stands in front of our server that answers.
    throw detail ? new NoWarehouse(detail) : new Error(NOT_THERE)
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'An error occurred' }))
    // Its words are for a program, which has to send the setup itself.
    if (response.status === 409)
      throw new NoSetup('stratif.io has to know where its events are, who did them, and when.')
    throw new Error(error.detail || `HTTP ${response.status}`)
  }

  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return undefined as T
  }

  const data = (await response.json()) as T
  if ((data as { error?: string } | null)?.error) logFailure()

  // Attach any SQL returned by the API to the query history entry so it's viewable in the log.
  if (taskId && data && typeof data === 'object' && 'sql' in data) {
    const sql = (data as Record<string, unknown>).sql
    if (sql) {
      useAppStore.getState().setQuerySql(taskId, sql as string | string[])
    }
  }

  return data
}

/** Where a program finds the server. */
export const serverUrl = () => API_URL || window.location.origin

/** What the server says of its own addresses. */
export const fetchReference = () => fetchApi<Reference>('/openapi.json')

/** What a program receives from an address, as it is: an error is an answer too. */
export async function fetchAsProgram(address: string, opts?: TaskOpts) {
  const options: RequestInit = { credentials: 'include' }
  const response = await fetchWithSemaphore(`${API_URL}${address}`, options, opts).catch(notThere)
  const text = await response.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {
    // What stands in front of our server answers with a page.
  }
  return { status: response.status, body }
}

/** Serialize active filters (Record<string, string|null>) to a JSON query param, omitting nulls. */
function serializeFilters(filters?: Record<string, string | null>): string | undefined {
  if (!filters) return undefined
  const active = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== null))
  return Object.keys(active).length > 0 ? JSON.stringify(active) : undefined
}

/** Where, when, with which conditions and about whom: what every question has. */
type Scoped = {
  connection_id?: string
  start_date?: string
  end_date?: string
  filters?: Record<string, string | null>
  /** Only the people at the end of these threads, as JSON. */
  people?: string
}

/** The address of a question. It does not say what is empty. */
function addressOf(path: string, { filters, ...asked }: Scoped & { [word: string]: unknown }) {
  const said = Object.entries({ ...asked, filters: serializeFilters(filters) })
    .filter(([, value]) => value)
    .map(([name, value]) => [name, String(value)])
  return `${path}?${new URLSearchParams(said)}`
}

export const fetchRawEvents = (
  params: Scoped & {
    limit?: number
    offset?: number
    event_name?: string
    user_id?: string
    sort_order?: 'asc' | 'desc'
    sort_field?: string
  },
  opts?: TaskOpts
) => fetchApi<RawEventsResponse>(addressOf('/api/raw/events', params), undefined, opts)

export const fetchUserEvents = (
  {
    user_id,
    ...params
  }: {
    user_id: string
    limit?: number
    offset?: number
    connection_id?: string
  },
  opts?: TaskOpts
) =>
  fetchApi<UserEventsResponse>(
    addressOf(`/api/users/${encodeURIComponent(user_id)}/events`, params),
    undefined,
    opts
  )

export const fetchUserList = (
  params: Scoped & {
    limit?: number
    offset?: number
    /** A part of their name. */
    search?: string
  },
  opts?: TaskOpts
) => fetchApi<UserListResponse>(addressOf('/api/users', params), undefined, opts)

export const fetchRetention = (
  params: Scoped & { granularity?: 'day' | 'week' | 'month' | 'quarter' | 'year' },
  opts?: TaskOpts
) => fetchApi<RetentionResponse>(addressOf('/api/retention', params), undefined, opts)

export const fetchPathAnalysis = (
  {
    event_filters,
    ...params
  }: Scoped & {
    start_event?: string
    end_event?: string
    min_path_length?: number
    max_path_length?: number
    max_time_between_events?: number
    time_unit?: string
    top_n?: number
    group_by?: string
    event_filters?: Record<string, Record<string, unknown>>
  },
  opts?: TaskOpts
) => {
  const each = event_filters && JSON.stringify(event_filters)
  const address = addressOf('/api/path-analysis', { ...params, event_filters: each })
  return fetchApi<PathAnalysisResponse>(address, undefined, opts)
}

/** The questions that the server has an answer for. */
export const fetchAnalyses = () => fetchApi<Analysis[]>('/api/analyses')

export const fetchAnalysis = (
  id: string,
  {
    words,
    ...scope
  }: Scoped & {
    /** What each word of the question is. An empty one can be anything. */
    words: Record<string, string>
    unit?: string
  },
  opts?: TaskOpts
) =>
  fetchApi<AnalysisAnswer>(
    addressOf(`/api/analyses/${id}`, { ...words, ...scope }),
    undefined,
    opts
  )

/** The people at the end of a thread, and what can be said of them. */
export const fetchThread = (
  {
    thread,
    ...scope
  }: Scoped & {
    thread: Stitch[]
    /** A property, to look only at it. */
    look?: string
  },
  opts?: TaskOpts
) => {
  const stitches = thread.length ? JSON.stringify(thread) : ''
  const address = addressOf('/api/thread', { ...scope, thread: stitches })
  return fetchApi<ThreadLine>(address, undefined, opts)
}

export const fetchStory = (scope: Scoped, opts?: TaskOpts) =>
  fetchApi<Story>(addressOf('/api/story', scope), undefined, opts)

/** What goes wrong, and what goes better. */
export const fetchBreaks = (scope: Scoped, opts?: TaskOpts) =>
  fetchApi<Found>(addressOf('/api/breaks', scope), undefined, opts)

export const fetchLoyalty = (scope: Scoped, opts?: TaskOpts) =>
  fetchApi<Loyalty>(addressOf('/api/loyalty', scope), undefined, opts)

/** The steps of a funnel to start with. None when no event leads to another. */
export const fetchFirstSteps = async (params: { connection_id?: string; start_date?: string }) => {
  const { steps } = await fetchApi<{ steps: string[] }>(
    addressOf('/api/path-funnel/first-steps', params),
    undefined,
    { meta: { cardName: 'Funnel', querySnippet: 'its first steps', auxiliary: true } }
  )
  return steps
}

export const fetchPathFunnel = (
  params: Scoped & {
    /** The steps, "a,b,c". The comma of a name comes after a backslash. */
    events: string
    by?: string
    /** The numbers of the steps that people can skip, "2,4". The first step is 1. */
    optional?: string | null
  },
  opts?: TaskOpts
) => fetchApi<PathFunnelResponse>(addressOf('/api/path-funnel', params), undefined, opts)

export const fetchPivotOptions = (connection_id?: string, opts?: TaskOpts) =>
  fetchApi<PivotOptionsResponse>(
    addressOf('/api/pivot/options', { connection_id }),
    undefined,
    opts
  )

export const fetchPivot = async (
  params: Scoped & {
    row_dimensions: string[]
    column_dimensions?: string[]
    measures: string[]
    event_filter?: string
    /** Only the rows with the highest first measure. */
    limit?: number
  },
  opts?: TaskOpts
) => {
  const answer = await fetchApi<PivotResponse>(addressOf('/api/pivot', params), undefined, opts)
  // It answers 200 when the question is wrong: a property that is not there, for one.
  if (answer.error) throw new Error(answer.error)
  return answer
}

// Connections

export const fetchConnections = (opts?: TaskOpts) =>
  fetchApi<Connection[]>('/api/connections', undefined, opts)

export const fetchConnection = (id: string, opts?: TaskOpts) =>
  fetchApi<Connection>(`/api/connections/${id}`, undefined, opts)

export const createConnection = (body: ConnectionCreate) =>
  fetchApi<Connection>('/api/connections', {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const updateConnection = (id: string, body: ConnectionUpdate) =>
  fetchApi<Connection>(`/api/connections/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })

export const deleteConnection = (id: string) =>
  fetchApi<void>(`/api/connections/${id}`, { method: 'DELETE' })

/** The server gives up by itself, later for a warehouse that has to wake up. */
export const testConnection = (id: string, opts?: TaskOpts) =>
  fetchApi<{ ok: boolean; db_type?: string; error?: string }>(
    `/api/connections/${id}/test`,
    { method: 'POST' },
    opts
  )

/** Nothing, as long as nobody chose the table. */
export const fetchSchemaConfig = (connId: string, opts?: TaskOpts) =>
  fetchApi<SchemaConfig | null>(`/api/connections/${connId}/schema`, undefined, opts)

export const upsertSchemaConfig = (connId: string, body: SchemaConfigBody) =>
  fetchApi<SchemaConfig>(`/api/connections/${connId}/schema`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })

/** Nothing, as long as nobody switched one on. */
export const fetchFilterConfig = (connId: string, opts?: TaskOpts) =>
  fetchApi<FilterConfig | null>(`/api/connections/${connId}/filters`, undefined, opts)

export const upsertFilterConfig = (connId: string, body: FilterConfigBody) =>
  fetchApi<FilterConfig>(`/api/connections/${connId}/filters`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })

/** Every column of the events of a connection, with its own name. */
export const fetchSetupColumns = (connId: string, opts?: TaskOpts) =>
  fetchApi<{ columns: string[] }>(`/api/connections/${connId}/schema/columns`, undefined, opts)

export const fetchSchemaDetect = (connId: string, eventsTable?: string) => {
  const qs = eventsTable ? `?events_table=${encodeURIComponent(eventsTable)}` : ''
  return fetchApi<SchemaDetectResponse>(`/api/connections/${connId}/schema/detect${qs}`)
}

/** Looks for the events, or reads the query that somebody wrote. */
export const fetchDiscovery = (
  connId: string,
  body: { answers: Answers } | { query: string },
  opts?: TaskOpts
) =>
  fetchApi<Discovery>(
    `/api/connections/${connId}/discover`,
    { method: 'POST', body: JSON.stringify(body) },
    opts
  )

export const fetchConnectionTables = (connId: string, opts?: TaskOpts) =>
  fetchApi<TablesResponse>(`/api/connections/${connId}/tables`, undefined, opts)

export const fetchConnectionColumns = (connId: string, table: string, opts?: TaskOpts) =>
  fetchApi<{ columns: string[] }>(
    `/api/connections/${connId}/columns?table=${encodeURIComponent(table)}`,
    undefined,
    opts
  )

export const fetchBrowse = (connId: string, catalog?: string, schema?: string, opts?: TaskOpts) => {
  const params = new URLSearchParams()
  if (catalog) params.set('catalog', catalog)
  if (schema) params.set('schema', schema)
  const qs = params.size ? `?${params}` : ''
  return fetchApi<{ items: Array<{ name: string; full_name: string; kind: string }> }>(
    `/api/connections/${connId}/browse${qs}`,
    undefined,
    opts
  )
}

export const fetchConnectionCredentials = (connId: string, opts?: TaskOpts) =>
  fetchApi<{ fields: Record<string, string | number | boolean | null> }>(
    `/api/connections/${connId}/credentials`,
    undefined,
    opts
  )

export const fetchMissionControlTrend = (
  params: Scoped & { metric: string; granularity?: string },
  opts?: TaskOpts
) =>
  fetchApi<MissionControlTrendResponse>(
    addressOf('/api/mission-control/trend', params),
    undefined,
    opts
  )

export const fetchMissionControlMetric = (params: Scoped & { metric: string }, opts?: TaskOpts) =>
  fetchApi<MissionControlMetricResponse>(
    addressOf('/api/mission-control/metric', params),
    undefined,
    opts
  )

export const fetchEventColumns = (connection_id: string, opts?: TaskOpts) =>
  fetchApi<{ columns: EventColumn[] }>(
    addressOf('/api/query-studio/events', { connection_id }),
    undefined,
    opts
  )

export const executeQueryStudio = (
  { sql, ...params }: { sql: string; connection_id?: string },
  opts?: TaskOpts
) =>
  fetchApi<QueryStudioResponse>(
    addressOf('/api/query-studio/execute', params),
    { method: 'POST', body: JSON.stringify({ sql }) },
    opts
  )
