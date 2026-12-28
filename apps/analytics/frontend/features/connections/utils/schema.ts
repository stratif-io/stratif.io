import { categoryOf } from '@/lib/categories'
import type { Answers, CustomProperty, FilterField, SchemaConfig, SchemaConfigBody } from '@/types'

export type UserIdentityKey =
  'email_field' | 'first_name_field' | 'last_name_field' | 'date_of_birth_field' | 'phone_field'

/** The settings of a connection, as its pages change them. */
export type SchemaFormState = {
  userIdField: string
  timestampField: string
  eventNameField: string
  eventsTable: string
  /** Instead of a table, with what was answered when it was found. */
  eventsQuery: string
  answers: Answers
  sessionTimeoutMinutes: number
  resurrectionWindowDays: number
  powerUserThresholdDays: number
  queryTimeoutSeconds: number
  maxConcurrentQueries: number
  customProps: CustomProperty[]
  userIdentityFields: Record<UserIdentityKey, string | null>
}

export type EnabledFields = Record<string, Pick<FilterField, 'label' | 'icon'>>

/** The category that the questions give it, whether somebody chose it or not. */
export const withCategory = (property: CustomProperty): CustomProperty => ({
  ...property,
  category: categoryOf({ value: property.name, category: property.category }),
})

/** What the server has. A connection that was never set up starts with the usual settings. */
export const formFrom = (schema?: Partial<SchemaConfig> | null): SchemaFormState => ({
  userIdField: schema?.user_id_field ?? '',
  timestampField: schema?.timestamp_field ?? '',
  eventNameField: schema?.event_name_field ?? '',
  eventsTable: schema?.events_table ?? '',
  eventsQuery: schema?.events_query ?? '',
  answers: schema?.answers ?? {},
  sessionTimeoutMinutes: schema?.session_timeout_minutes ?? 30,
  resurrectionWindowDays: schema?.resurrection_window_days ?? 30,
  powerUserThresholdDays: schema?.power_user_threshold_days ?? 4,
  queryTimeoutSeconds: schema?.query_timeout_seconds ?? 10,
  maxConcurrentQueries: schema?.max_concurrent_queries ?? 5,
  customProps: (schema?.custom_properties ?? []).map(withCategory),
  userIdentityFields: {
    email_field: schema?.email_field ?? null,
    first_name_field: schema?.first_name_field ?? null,
    last_name_field: schema?.last_name_field ?? null,
    date_of_birth_field: schema?.date_of_birth_field ?? null,
    phone_field: schema?.phone_field ?? null,
  },
})

/** What a property is called: "plan" for the column traits.plan, unless it has a name. */
export const propertyName = ({ name, path }: Pick<CustomProperty, 'name' | 'path'>) =>
  name.trim() || path.split('.').pop()!

/** The column of a field: one of the required ones, or one about the person. */
export const columnOf = ({ userIdentityFields, ...form }: SchemaFormState, field: string) =>
  ({ ...form, ...userIdentityFields })[field as UserIdentityKey | 'userIdField']

/** Whether one of these columns is there, or holds it: traits for traits.plan. */
export function hasColumn(columns: string[], path: string) {
  const wanted = path.toLowerCase()
  return columns
    .map((column) => column.toLowerCase())
    .some((column) => wanted === column || wanted.startsWith(`${column}.`))
}

/** The columns that a field of its own already holds: they are no properties. */
export const mappedColumns = (form: SchemaFormState) =>
  new Set<string | null>([
    form.userIdField,
    form.eventNameField,
    form.timestampField,
    ...Object.values(form.userIdentityFields),
  ])

/** What changes in the form once these suggestions are accepted. */
export function withColumns(
  { userIdField, eventNameField, timestampField, userIdentityFields }: SchemaFormState,
  accepted: { fieldKey: string; proposedColumn: string }[]
): Partial<SchemaFormState> {
  const required = { userIdField, eventNameField, timestampField }
  const columns = accepted.map(({ fieldKey, proposedColumn }) => [fieldKey, proposedColumn])
  const of = (isRequired: boolean) =>
    Object.fromEntries(columns.filter(([field]) => field in required === isRequired))
  return {
    ...required,
    ...of(true),
    userIdentityFields: { ...userIdentityFields, ...of(false) },
  }
}

/** Where a property is. A warehouse may write its columns in capitals, but not their keys. */
const placeOf = ({ path }: CustomProperty) => path.replace(/^[^.]+/, (name) => name.toLowerCase())
const isKey = ({ path }: CustomProperty) => path.includes('.')
const holderOf = (property: CustomProperty) => placeOf(property).split('.')[0]

/**
 * The properties that were found, with the names that we gave them. The search only reads some
 * events: a property that it did not see stays, as long as the column that holds it is there.
 */
function withOurs(ours: CustomProperty[], found: CustomProperty[]) {
  const known = found.map(
    (one) => ours.find((mine) => mine.id === one.id || placeOf(mine) === placeOf(one)) ?? one
  )
  const names = new Set(known.map(({ name }) => name))
  const holders = new Set(found.filter(isKey).map(holderOf))
  const unseen = ours.filter(
    (one) => isKey(one) && holders.has(holderOf(one)) && !names.has(one.name)
  )
  return [...new Set([...known, ...unseen])]
}

/** The form with the setup that was found. */
export function withFound(form: SchemaFormState, found: SchemaConfigBody): SchemaFormState {
  const { sessionTimeoutMinutes, resurrectionWindowDays, powerUserThresholdDays } = form
  const { queryTimeoutSeconds, maxConcurrentQueries } = form
  const next = formFrom(found)
  return {
    ...next,
    customProps: withOurs(form.customProps, next.customProps),
    sessionTimeoutMinutes,
    resurrectionWindowDays,
    powerUserThresholdDays,
    queryTimeoutSeconds,
    maxConcurrentQueries,
  }
}

/** The events of a table. It has none of the columns that a query gives. */
export function withTable(form: SchemaFormState, eventsTable: string): SchemaFormState {
  const { customProps, userIdField, timestampField, eventNameField, userIdentityFields } =
    form.eventsQuery ? formFrom() : form
  return {
    ...form,
    eventsTable,
    eventsQuery: '',
    answers: {},
    customProps,
    userIdField,
    timestampField,
    eventNameField,
    userIdentityFields,
  }
}

/** What the server is given. It refuses a property without a column: that one can wait. */
export const bodyOf = (form: SchemaFormState): SchemaConfigBody => ({
  user_id_field: form.userIdField,
  event_name_field: form.eventNameField,
  timestamp_field: form.timestampField,
  events_table: form.eventsTable,
  events_query: form.eventsQuery,
  answers: form.answers,
  session_timeout_minutes: form.sessionTimeoutMinutes,
  resurrection_window_days: form.resurrectionWindowDays,
  power_user_threshold_days: form.powerUserThresholdDays,
  query_timeout_seconds: form.queryTimeoutSeconds,
  max_concurrent_queries: form.maxConcurrentQueries,
  custom_properties: form.customProps
    .filter(({ path }) => path)
    .map((property) => ({ ...property, name: propertyName(property) })),
  ...form.userIdentityFields,
})

/**
 * The filters that are on, in order. A field that has no column any more has no filter either, and
 * the time needs none: every question says when.
 */
export function filtersOf(form: SchemaFormState, enabled: EnabledFields): FilterField[] {
  const columns: Record<string, string | null> = {
    $user_id_field: form.userIdField,
    $event_name_field: form.eventNameField,
    ...Object.fromEntries(
      Object.entries(form.userIdentityFields).map(([key, column]) => [`$${key}`, column])
    ),
    ...Object.fromEntries(form.customProps.map(({ id, path }) => [id, path])),
  }
  return Object.entries(enabled)
    .filter(([ref]) => columns[ref])
    .map(([ref, { label, icon }]) => ({ ref, field: '', label, icon }))
}
