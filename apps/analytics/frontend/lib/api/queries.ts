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
  Discovery,
  TablesResponse,
  MissionControlMetricResponse,
  MissionControlTrendResponse,
  QueryStudioResponse,
  Stitch,
  ThreadLine,
} from '@/types'
import { fetchWithSemaphore, type TaskOpts } from './semaphore'
import { useAppStore } from '@/stores'

const API_URL = import.meta.env.VITE_API_URL || ''

const headers: HeadersInit = {
  'Content-Type': 'application/json',
}

async function fetchApi<T>(
  endpoint: string,
  options?: RequestInit,
  taskOpts?: TaskOpts
): Promise<T> {
  // Pre-generate a stable task ID so we can attach the API-returned SQL to the history entry.
  const taskId = taskOpts?.meta ? randomId() : undefined
  const opts: TaskOpts | undefined = taskId
    ? { ...taskOpts, meta: { ...taskOpts!.meta!, id: taskId } }
    : taskOpts

  const response = await fetchWithSemaphore(
    `${API_URL}${endpoint}`,
    {
      ...options,
      credentials: 'include',
      headers: { ...headers, ...options?.headers },
    },
    opts
  ).catch((error: unknown) => {
    // Each browser has its own words for a server that is not there.
    throw error instanceof TypeError ? new Error('stratif.io could not reach its server.') : error
  })

  // The request came back, but the query did not work: the log says so.
  const logFailure = () => taskId && useAppStore.getState().markQueryFinish(taskId, 'failed')
  if (!response.ok) logFailure()

  if (response.status === 503) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.detail ?? 'Connection lost — please retry.')
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'An error occurred' }))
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

/** Serialize active filters (Record<string, string|null>) to a JSON query param, omitting nulls. */
function serializeFilters(filters?: Record<string, string | null>): string | undefined {
  if (!filters) return undefined
  const active = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== null))
  return Object.keys(active).length > 0 ? JSON.stringify(active) : undefined
}

export const fetchRawEvents = (
  params: {
    limit?: number
    offset?: number
    event_name?: string
    user_id?: string
    sort_order?: 'asc' | 'desc'
    sort_field?: string
    start_date?: string
    end_date?: string
    filters?: Record<string, string | null>
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  if (params.limit) searchParams.set('limit', String(params.limit))
  if (params.offset) searchParams.set('offset', String(params.offset))
  if (params.event_name) searchParams.set('event_name', params.event_name)
  if (params.user_id) searchParams.set('user_id', params.user_id)
  if (params.sort_order) searchParams.set('sort_order', params.sort_order)
  if (params.sort_field) searchParams.set('sort_field', params.sort_field)
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  const f = serializeFilters(params.filters)
  if (f) searchParams.set('filters', f)
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)

  return fetchApi<RawEventsResponse>(`/api/raw/events?${searchParams}`, undefined, opts)
}

export const fetchUserEvents = (
  params: {
    user_id: string
    limit?: number
    offset?: number
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  if (params.limit) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)
  return fetchApi<UserEventsResponse>(
    `/api/users/${encodeURIComponent(params.user_id)}/events?${searchParams}`,
    undefined,
    opts
  )
}

export const fetchUserList = (
  params: {
    start_date?: string
    end_date?: string
    limit?: number
    offset?: number
    connection_id?: string
    filters?: Record<string, string | null>
    /** A part of their name. */
    search?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)
  if (params.search) searchParams.set('search', params.search)
  const f = serializeFilters(params.filters)
  if (f) searchParams.set('filters', f)
  return fetchApi<UserListResponse>(`/api/users?${searchParams}`, undefined, opts)
}

export const fetchRetention = (
  params: {
    start_date?: string
    end_date?: string
    granularity?: 'day' | 'week' | 'month' | 'quarter' | 'year'
    filters?: Record<string, string | null>
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  if (params.granularity) searchParams.set('granularity', params.granularity)
  const f = serializeFilters(params.filters)
  if (f) searchParams.set('filters', f)
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)

  return fetchApi<RetentionResponse>(`/api/retention?${searchParams}`, undefined, opts)
}

export const fetchPathAnalysis = (
  params: {
    start_event?: string
    end_event?: string
    min_path_length?: number
    max_path_length?: number
    max_time_between_events?: number
    time_unit?: string
    top_n?: number
    group_by?: string
    start_date?: string
    end_date?: string
    filters?: Record<string, string | null>
    event_filters?: Record<string, Record<string, unknown>>
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  if (params.start_event) searchParams.set('start_event', params.start_event)
  if (params.end_event) searchParams.set('end_event', params.end_event)
  if (params.min_path_length) searchParams.set('min_path_length', String(params.min_path_length))
  if (params.max_path_length) searchParams.set('max_path_length', String(params.max_path_length))
  if (params.max_time_between_events)
    searchParams.set('max_time_between_events', String(params.max_time_between_events))
  if (params.time_unit) searchParams.set('time_unit', params.time_unit)
  if (params.top_n) searchParams.set('top_n', String(params.top_n))
  if (params.group_by) searchParams.set('group_by', params.group_by)
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  const f = serializeFilters(params.filters)
  if (f) searchParams.set('filters', f)
  if (params.event_filters) searchParams.set('event_filters', JSON.stringify(params.event_filters))
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)

  return fetchApi<PathAnalysisResponse>(`/api/path-analysis?${searchParams}`, undefined, opts)
}

/** The questions that the server has an answer for. */
export const fetchAnalyses = () => fetchApi<Analysis[]>('/api/analyses')

export const fetchAnalysis = (
  id: string,
  {
    words,
    filters,
    ...about
  }: {
    /** What each word of the question is. An empty one can be anything. */
    words: Record<string, string>
    unit?: string
    start_date?: string
    end_date?: string
    filters?: Record<string, string | null>
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const asked = { ...words, ...about, filters: serializeFilters(filters) ?? '' }
  const searchParams = new URLSearchParams(Object.entries(asked).filter(([, value]) => value))
  return fetchApi<AnalysisAnswer>(`/api/analyses/${id}?${searchParams}`, undefined, opts)
}

/** The people at the end of a thread, and what can be said of them. */
export const fetchThread = (
  {
    thread,
    filters,
    ...about
  }: {
    thread: Stitch[]
    /** A property, to look only at it. */
    look?: string
    start_date?: string
    end_date?: string
    filters?: Record<string, string | null>
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const stitches = thread.length ? JSON.stringify(thread) : ''
  const asked = { ...about, thread: stitches, filters: serializeFilters(filters) ?? '' }
  const searchParams = new URLSearchParams(Object.entries(asked).filter(([, value]) => value))
  return fetchApi<ThreadLine>(`/api/thread?${searchParams}`, undefined, opts)
}

/** The steps of a funnel to start with. None when no event leads to another. */
export const fetchFirstSteps = async (params: { connection_id?: string; start_date?: string }) => {
  const asked = new URLSearchParams(Object.entries(params).filter(([, value]) => value))
  const { steps } = await fetchApi<{ steps: string[] }>(
    `/api/path-funnel/first-steps?${asked}`,
    undefined,
    { meta: { cardName: 'Funnel', querySnippet: 'its first steps', auxiliary: true } }
  )
  return steps
}

export const fetchPathFunnel = (
  params: {
    events: string[]
    start_date?: string
    end_date?: string
    device_type?: string
    filters?: Record<string, string | null>
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  searchParams.set('events', params.events.join(','))
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  if (params.device_type) searchParams.set('device_type', params.device_type)
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)
  const f = serializeFilters(params.filters)
  if (f) searchParams.set('filters', f)

  return fetchApi<PathFunnelResponse>(`/api/path-funnel?${searchParams}`, undefined, opts)
}

export const fetchPivotOptions = (connection_id?: string, opts?: TaskOpts) => {
  const searchParams = new URLSearchParams()
  if (connection_id) searchParams.set('connection_id', connection_id)
  return fetchApi<PivotOptionsResponse>(`/api/pivot/options?${searchParams}`, undefined, opts)
}

export const fetchPivot = (
  params: {
    row_dimensions: string[]
    column_dimensions?: string[]
    measures: string[]
    start_date?: string
    end_date?: string
    event_filter?: string
    filters?: Record<string, string | null>
    /** Only the rows with the highest first measure. */
    limit?: number
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  searchParams.set('row_dimensions', params.row_dimensions.join(','))
  searchParams.set('column_dimensions', (params.column_dimensions || []).join(','))
  searchParams.set('measures', params.measures.join(','))
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  if (params.event_filter) searchParams.set('event_filter', params.event_filter)
  const f = serializeFilters(params.filters)
  if (f) searchParams.set('filters', f)
  if (params.limit) searchParams.set('limit', String(params.limit))
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)

  // It answers 200 when the question is wrong: a property that is not there, for one.
  return fetchApi<PivotResponse>(`/api/pivot?${searchParams}`, undefined, opts).then((answer) => {
    if (answer.error) throw new Error(answer.error)
    return answer
  })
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
  params: {
    metric: string
    granularity?: string
    start_date?: string
    end_date?: string
    filters?: Record<string, string | null>
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  searchParams.set('metric', params.metric)
  if (params.granularity) searchParams.set('granularity', params.granularity)
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  const f = serializeFilters(params.filters)
  if (f) searchParams.set('filters', f)
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)

  return fetchApi<MissionControlTrendResponse>(
    `/api/mission-control/trend?${searchParams}`,
    undefined,
    opts
  )
}

export const fetchMissionControlMetric = (
  params: {
    metric: string
    start_date?: string
    end_date?: string
    filters?: Record<string, string | null>
    connection_id?: string
  },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  searchParams.set('metric', params.metric)
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  const f = serializeFilters(params.filters)
  if (f) searchParams.set('filters', f)
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)

  return fetchApi<MissionControlMetricResponse>(
    `/api/mission-control/metric?${searchParams}`,
    undefined,
    opts
  )
}

export const executeQueryStudio = (
  params: { sql: string; connection_id?: string },
  opts?: TaskOpts
) => {
  const searchParams = new URLSearchParams()
  if (params.connection_id) searchParams.set('connection_id', params.connection_id)
  return fetchApi<QueryStudioResponse>(
    `/api/query-studio/execute?${searchParams}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql: params.sql }),
    },
    opts
  )
}
