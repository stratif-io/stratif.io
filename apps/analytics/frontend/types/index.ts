export interface DateRange {
  from: Date | null
  to: Date | null
}

export type Granularity = 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year'

export interface Event {
  user_id: string
  event_name: string
  timestamp: string
  properties: Record<string, unknown>
  session_id?: string
  device_type?: string
}

export interface RawEventsResponse {
  sql?: string | string[]
  total: number
  limit: number
  offset: number
  data: Event[]
}

export interface UserEventsResponse {
  sql?: string | string[]
  user_id: string
  limit: number
  offset: number
  data: Event[]
}

export interface UserSummary {
  user_id: string
  event_count: number
  first_seen: string
  last_seen: string
}

export interface UserListResponse {
  sql?: string | string[]
  total: number
  limit: number
  offset: number
  data: UserSummary[]
}

export interface RetentionCohort {
  cohort_date: string
  cohort_size: number
  /** How many of them came, 0 being the unit of arrival. `null` for a unit that is not over. */
  people_series: (number | null)[]
}

export interface RetentionResponse {
  sql?: string | string[]
  granularity: string
  total_available_cohorts: number
  data: RetentionCohort[]
}

export interface PathAnalysisData {
  path: string
  path_length: number
  occurrence_count: number
  unique_users: number
  percentage_of_total: number
  avg_time_to_complete: number | null
}

export interface PathAnalysisResponse {
  sql?: string | string[]
  start_event: string | null
  end_event: string | null
  min_path_length: number
  max_path_length: number
  max_time_between_events: number | null
  time_unit: string
  group_by: string
  date_range: [string | null, string | null] | null
  event_filters: Record<string, Record<string, unknown>> | null
  total_paths: number
  data: PathAnalysisData[]
}

export interface FunnelStepData {
  step: number
  event: string
  occurrences: number
  users: number
  step_conversion_rate: number
  overall_conversion_rate: number
  dropoff_rate: number
  dropoff_users: number
  /** People can go without it from the step before to the next one: these did it on the way. */
  optional?: boolean
  /** How many of them got to the next one. */
  went_on?: number
}

/** How far some people go. */
export interface FunnelGoing {
  /** How many did each step. */
  users: number[]
  /** At the place of a step that people can skip, how many did it and then the next one. */
  went_on?: (number | null)[]
}
/** The people whose first step says the same of them. */
export interface FunnelGroup extends FunnelGoing {
  value: string | null
}
export interface PathFunnelResponse {
  sql?: string | string[]
  events: string[]
  total_steps: number
  data: FunnelStepData[]
  /** By a property: the biggest groups first, then how far the people of the others go. */
  groups?: FunnelGroup[]
  others?: ({ groups: number } & FunnelGoing) | null
  /** How many groups have enough people to compare them with the others. */
  compared?: number
  /** What sets a group apart, the most certain first: from a step to another. The first is 1. */
  apart?: { group: string | null; from_step: number; to_step: number }[]
}

export interface DimensionOption {
  value: string
  label: string
  category?: string
}

export interface PivotOptionsResponse {
  dimensions: DimensionOption[]
  measures: DimensionOption[]
  numeric_dimensions?: DimensionOption[]
  /** Dynamic filter options keyed by field name, e.g. { country: [...], browser: [...] } */
  [key: string]: string[] | DimensionOption[] | undefined
}

export interface PivotResponse {
  sql?: string | string[]
  dimensions: string[]
  column_dimensions?: string[]
  column_headers?: Array<Record<string, unknown>>
  measures: string[]
  data: Array<Record<string, unknown>>
  pivoted?: boolean
}

// Connections

export type DbType =
  | 'duckdb'
  | 'databricks'
  | 'postgresql'
  | 'mysql'
  | 'sqlite'
  | 'snowflake'
  | 'clickhouse'
  | 'bigquery'
export type PropertyType = 'string' | 'number' | 'boolean' | 'timestamp'

export interface CustomProperty {
  id?: string
  name: string
  path: string
  type: PropertyType
  category?: string
}

export interface SchemaDetectColumn {
  name: string
  type: string
}

export interface SchemaDetectResponse {
  tables: string[]
  events_table?: string
  columns: SchemaDetectColumn[]
  suggestions: {
    user_id_field?: string
    timestamp_field?: string
    event_name_field?: string
    email_field?: string
    first_name_field?: string
    last_name_field?: string
    date_of_birth_field?: string
    phone_field?: string
  }
  proposed_custom_properties: Array<{
    name: string
    path: string
    type: PropertyType
    category?: string
  }>
}

export interface Connection {
  id: string
  name: string
  db_type: DbType
  created_at: string
  updated_at: string
  schema_config: SchemaConfig | null
}

export interface SchemaConfig {
  id: string
  connection_id: string
  user_id_field: string
  timestamp_field: string
  event_name_field: string
  events_table: string
  /** Gives the events instead of a table, when they are in several ones. */
  events_query?: string
  /** What was answered when the events were looked for. */
  answers?: Answers
  custom_properties: CustomProperty[]
  session_timeout_minutes: number
  resurrection_window_days?: number
  power_user_threshold_days?: number
  query_timeout_seconds?: number
  max_concurrent_queries?: number
  email_field?: string | null
  first_name_field?: string | null
  last_name_field?: string | null
  date_of_birth_field?: string | null
  phone_field?: string | null
  updated_at: string
}

export interface TableEntry {
  catalog: string | null
  table_schema: string | null
  name: string
  full_name: string
}

export interface TablesResponse {
  tables: TableEntry[]
}

export interface FilterField {
  ref: string // UUID (custom props) or "$<schema_key>" (system fields); "" = legacy
  field: string // legacy path string; "" for new entries
  label: string
  icon: string
}

export interface FilterConfig {
  id: string
  connection_id: string
  filter_fields: FilterField[]
  updated_at: string
}

export interface ConnectionCreate {
  name: string
  db_type: DbType
  credentials: Record<string, unknown>
}

export interface ConnectionUpdate {
  name?: string
  credentials?: Record<string, unknown>
}

export interface SchemaConfigBody {
  user_id_field: string
  timestamp_field: string
  event_name_field: string
  events_table: string
  /** Gives the events instead of a table, when they are in several ones. */
  events_query?: string
  /** What was answered when the events were looked for. */
  answers?: Answers
  custom_properties: CustomProperty[]
  session_timeout_minutes: number
  resurrection_window_days?: number
  power_user_threshold_days?: number
  query_timeout_seconds?: number
  max_concurrent_queries?: number
  email_field?: string | null
  first_name_field?: string | null
  last_name_field?: string | null
  date_of_birth_field?: string | null
  phone_field?: string | null
}

export interface FilterConfigBody {
  filter_fields: FilterField[]
}

/** By the id of a question. */
export type Answers = Record<string, string[]>

export interface DiscoveryQuestion {
  id: string
  text: string
  options: { value: string; label: string; detail: string }[]
  several: boolean
  /** Whether nothing at all is an answer. */
  optional: boolean
  answer: string[]
}

/** The events of a database: how to read them, and what is in them. */
export interface Discovery {
  /** Nothing for a database that we do not know. */
  tool: string | null
  questions: DiscoveryQuestion[]
  settings: SchemaConfigBody
  filters: FilterField[]
  preview: {
    events: number
    people: number
    first: string | null
    last: string | null
    /** The most common ones. */
    actions: { name: string; events: number; people: number }[]
    /** How many there are in all. */
    kinds: number
  }
  notes: string[]
}

/** A word of a question that can change. */
export type AnalysisWord =
  /** `any` is what the question says when it can be anything. */
  | { kind: 'event'; any: string | null; step: 'first' | 'last' }
  | { kind: 'property'; categories: string[] }
  | { kind: 'unit' }
  /** One of a few that are always the same. `any` is what the question says without one. */
  | { kind: 'choice'; options: string[]; any: string }

/** What a page is about: a part of the menu, and of the Overview. */
export type Section = 'Audience' | 'Behavior' | 'Conversion' | 'Retention'

/** A question that the server has an answer for. */
export interface Analysis {
  id: string
  section: Section
  name: string
  /** The lines of a drawing of 24 by 24. */
  icon: string
  /** The words that can change are between braces. */
  question: string
  words: Record<string, AnalysisWord>
  figure: 'columns' | 'layers' | 'ranks' | 'clock' | 'beads'
  /** What the figure counts. */
  counts: string
  /** What is said of the people behind the numbers of a column, by its name. */
  people: Record<string, string>
}

export interface AnalysisColumn {
  name: string
  kind: 'text' | 'day' | 'number' | 'percent' | 'average'
}

export type AnalysisValue = string | number | null

export interface AnalysisAnswer {
  sql: string
  rows: AnalysisValue[][]
  /** Without them, nothing happened. */
  title?: string
  detail?: string
  columns?: AnalysisColumn[]
  /** The last row adds up what has no row of its own. */
  has_rest?: boolean
}

export interface MissionControlMetrics {
  total_events: number
  unique_users: number
  total_sessions: number
  avg_session_duration_sec: number
  avg_events_per_session: number
  new_users: number
  returning_users: number
  resurrected_users: number
  churned_users: number
  retention_rate: number
  wau: number
  avg_active_days: number
  power_users: number
  dau_mau_ratio: number
}

export interface MetricBreakdown {
  retained_count?: number
  prev_unique_users?: number
}

export interface MissionControlMetricResponse {
  sql?: string | string[]
  metric: string
  /** Nothing when it needs a period, and has none. */
  current: number | null
  previous: number | null
  breakdown?: MetricBreakdown
}

export interface MissionControlTrendPoint {
  date: string
  value: number
}

export interface MissionControlTrendResponse {
  sql?: string | string[]
  metric: string
  data: MissionControlTrendPoint[]
}

/** What a query finds in `events`, and how it reads it: a property can be inside a JSON. */
export interface EventColumn {
  name: string
  sql: string
}

export interface QueryStudioResponse {
  columns: string[]
  rows: unknown[][]
  execution_time_ms: number
  error?: string | null
}

/**
 * A choice that keeps a part of some people: those who did something, those with a value, those
 * who came in these days… `not` keeps the others.
 */
export type Stitch = { not?: boolean } & (
  | {
      did: string
      /** They had not done this other one yet, after the last step of the thread. */
      before?: string
    }
  | {
      is: string
      /** `null`: nobody has said it. */
      value: string | null
      /** It is what this event had. */
      event?: string
      /** It is what the last step of the thread had, that time. */
      step?: true
    }
  /** Both days are in it. With `not`, they can be the days without an `event`. */
  | { from: string; to: string; event?: string }
  /** Nothing else after the last event of the thread. */
  | { stopped: true }
  /** On more than one day. */
  | { returned: true }
  /** On this many days or more. */
  | { days: number; event?: string }
  /** A single event. */
  | { once: true }
  | Behind
)

/** The people behind a number of an analysis: a column that counts them, and the first cell of a row. */
export interface Behind {
  analysis: string
  count: string
  row: string | null
  /** The question, with the conditions that only it has. A day is the usual unit. */
  words?: Record<string, string>
  unit?: Granularity
  filters?: Record<string, string>
}

export interface ThreadRow {
  /** Goes on with the people of this row. */
  stitch: Stitch
  people: number
  /** How many of the people to compare with. `null` when they cannot be. */
  others: number | null
  /** It is much more often true of these people than of the others. */
  stands_out: boolean
}

/** One way to look at the people of a line: what they did next, their country, when they came… */
export interface ThreadLook {
  kind: 'events' | 'next' | 'property' | 'time' | 'returned'
  property?: string
  /** How many rows there are. The most common ones are here. */
  values: number
  rows: ThreadRow[]
  /** It answers the question that the last choice asks. */
  first: boolean
  /** How far apart the row that stands out sets these people. Without one, 0. */
  lead: number
}

/** Days, both included, as a stitch has them. */
export interface Days {
  from: string
  to: string
}

export type CountedDays = Days & { people: number }

/** A moment of a story: a day, a week or a month, or a few of them in a row. */
export type StoryMoment = Days &
  (
    | { kind: 'start'; people: number; first_day: string; is_record: boolean; day?: BusyDay }
    | { kind: 'now'; people: number; is_record: boolean; day?: BusyDay }
    | {
        kind: 'rise' | 'fall' | 'record'
        people: number
        before?: CountedDays
        /** The last days before it goes back. `null` when it has not. */
        until?: Days | null
        day?: BusyDay
      }
    /** `each` week or month, on average. `people` counts once those who came in several. */
    | { kind: 'quiet' | 'steady'; each: number; people: number; day?: FarDay; empty_day?: FarDay }
    | { kind: 'climb' | 'slide'; first: CountedDays; last: CountedDays }
  )

/** The day that made most of a week or of a month. */
type BusyDay = CountedDays & { is_record: boolean }

/** A day with far more people than the same day of the other weeks, or far fewer than `usual`. */
export type FarDay = CountedDays & { usual: number }

/** What happened in a period, and what people do more or less than before. */
export interface Story {
  unit: 'day' | 'week' | 'month'
  /** From its first event to its last one, or to the ends of the period. */
  days: Days | null
  people: number
  moments: StoryMoment[]
  change: HabitChange | null
  sql?: string[]
}

/** Since these days, more people do this, or less: `people` of the `of` who came. */
export type HabitChange = Days & {
  event: string
  is_new: boolean
  /** More people came, or fewer, and about as many did it. */
  by_others: boolean
  people: number
  of: number
  before: { people: number; of: number }
}

/** What changed since `from`, until the last day that is over. */
interface Changed extends Days {
  /** The properties of those it touches. None is everybody. */
  group: Record<string, string>
  people: number
  sql: string
}

/** Those who are more than before. They seldom end it, or often, and always did. */
export interface Because {
  group: Record<string, string>
  people: number
  /** Their part of all these times, now and before. */
  part: number
  part_before: number
  /** What they end, now and before, and what all the others end now. */
  share: number
  share_before: number | null
  elsewhere: number
}

/** How often something ends. */
interface Often extends Changed {
  /** Of the times that these people started it. */
  share: number
  /** The share of all the others, when they are not too few. */
  elsewhere: number | null
  /** The one of the same people, before. */
  before: number | null
  /** Everybody ends it more, or less, because others come. */
  because?: Because
  weeks: { from: string; share: number | null; elsewhere: number | null; part?: number | null }[]
}

/** People do `end` in the day that follows `start`. */
export interface ChangedStep extends Often {
  kind: 'step'
  start: string
  end: string
}

/** New people come back in the week that follows their first day. */
export interface ChangedReturn extends Often {
  kind: 'return'
}

/** A place where people no longer come from: so many still do in a week, on average. */
export interface SourceStopped extends Changed {
  kind: 'source'
  /** How many came in a week. */
  before: number
  /** Other values of the same property, that stopped with it. */
  also: string[]
  /** So many more come from another one. `null` when nothing says where they come from. */
  gained: { value: string | null; people: number } | null
  weeks: { from: string; people: number; gained: number | null }[]
}

/** People who `came` in some weeks: so many are `gone`, nobody saw them in the last ones. */
export interface PeopleLeaving extends Changed {
  kind: 'people'
  came: Days
  away: Days
  gone: number
  /** The share of all the others who are gone. */
  elsewhere: number
  weeks: { from: string; people: number }[]
}

export type Break = ChangedStep | ChangedReturn | SourceStopped | PeopleLeaving

/** What goes wrong, the worst first, and what goes better when there is room for it. */
export interface Found {
  breaks: Break[]
  better: ChangedStep | ChangedReturn | null
}

/** Those who came on `days` days or more, and on less than the next group. */
export interface LoyaltyGroup {
  days: number
  here: number
  away: number
  gone: number
}

/** On how many days people came, and since when they are away. */
export interface Loyalty {
  /** The days that count, up to the last one. There are none when nobody came. */
  first?: string
  last?: string
  /** Without coming for so many days, they are gone. */
  window: number
  people: number
  groups: LoyaltyGroup[]
  /** Some of them when they are many, and the days on which they came. 0 is the first one. */
  crowd: [person: string, days: number[]][]
  sql?: string[]
}

export interface ThreadLine {
  people: number
  /** How many people they are compared with, and the choice that separates them. */
  others: number
  split: Stitch | null
  looks: ThreadLook[]
  sql: string
}

/** What the server says of a value, in the words of OpenAPI. */
export interface Schema {
  type?: string
  /** What a text is the name of: an event, a property. */
  format?: string
  description?: string
  enum?: string[]
  minimum?: number
  maximum?: number
  default?: unknown
  examples?: unknown[]
  $ref?: string
  anyOf?: Schema[]
  items?: Schema
  properties?: Record<string, Schema>
  additionalProperties?: boolean | Schema
}

export interface ApiParameter {
  name: string
  in: 'query' | 'path'
  required?: boolean
  description?: string
  schema: Schema
}

interface ApiContent {
  content?: { 'application/json': { schema: Schema } }
}

/** One address of the server. */
export interface ApiRoute {
  tags: string[]
  summary: string
  description: string
  parameters?: ApiParameter[]
  requestBody?: ApiContent
  responses: Record<string, ApiContent>
  /** It wants a key. */
  security?: object[]
}

/** What the server says of itself, at /openapi.json. */
export interface Reference {
  info: { description: string }
  tags: { name: string; description: string }[]
  paths: Record<string, Record<string, ApiRoute>>
  components: { schemas: Record<string, Schema> }
}
