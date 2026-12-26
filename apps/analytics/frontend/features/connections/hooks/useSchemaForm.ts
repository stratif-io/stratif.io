import { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { randomId } from '@stratif-io/design-system'
import type { Discovery, FilterField, SchemaConfigBody, SchemaDetectColumn } from '@/types'
import { migrateFilterFields } from '../utils/migrateFilterFields'
import {
  bodyOf,
  columnOf,
  filtersOf,
  formFrom,
  mappedColumns,
  withCategory,
  withColumns,
  withFound,
  type EnabledFields,
  type SchemaFormState,
} from '../utils/schema'
import { useAutosave } from './useAutosave'
import {
  useDetectSchema,
  useFilterConfig,
  useSchemaConfig,
  useUpsertFilterConfig,
  useUpsertSchemaConfig,
} from './useConnectionsData'

/** A column that was found for a field, until somebody says yes or no. */
export type PendingDetection = {
  fieldKey: string
  label: string
  proposedColumn: string
}

const SUGGESTIONS = [
  { from: 'user_id_field', fieldKey: 'userIdField', label: 'User ID' },
  { from: 'event_name_field', fieldKey: 'eventNameField', label: 'Event name' },
  { from: 'timestamp_field', fieldKey: 'timestampField', label: 'Timestamp' },
  { from: 'email_field', fieldKey: 'email_field', label: 'Email' },
  { from: 'first_name_field', fieldKey: 'first_name_field', label: 'First name' },
  { from: 'last_name_field', fieldKey: 'last_name_field', label: 'Last name' },
  { from: 'date_of_birth_field', fieldKey: 'date_of_birth_field', label: 'Date of birth' },
  { from: 'phone_field', fieldKey: 'phone_field', label: 'Phone' },
] as const

export type SchemaForm = ReturnType<typeof useSchemaForm>

const byRef = (fields: FilterField[]): EnabledFields =>
  Object.fromEntries(fields.map(({ ref, label, icon }) => [ref, { label, icon }]))
const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const after = <T>(update: SetStateAction<T>, before: T) =>
  typeof update === 'function' ? (update as (before: T) => T)(before) : update

/** The settings of a connection. A change is saved by itself; opening them saves nothing. */
export function useSchemaForm(connId: string) {
  const { data: schemaConfig } = useSchemaConfig(connId)
  const { data: filterConfig, isSuccess: filterConfigLoaded } = useFilterConfig(connId)
  const upsert = useUpsertSchemaConfig(connId)
  const upsertFilter = useUpsertFilterConfig(connId)
  const detect = useDetectSchema(connId)

  const [pendingDetections, setPendingDetections] = useState<PendingDetection[]>([])
  const [detectedColumns, setDetectedColumns] = useState<SchemaDetectColumn[]>([])
  const [foundNothing, setFoundNothing] = useState(false)

  // What the server has, until somebody changes something.
  const isKnown = schemaConfig !== undefined
  const loadedForm = useMemo(() => formFrom(schemaConfig), [schemaConfig])
  const loadedFields = useMemo((): EnabledFields => {
    if (!isKnown || !filterConfigLoaded) return {}
    const saved = migrateFilterFields(filterConfig?.filter_fields ?? [], schemaConfig)
    return byRef(saved)
  }, [isKnown, filterConfigLoaded, filterConfig, schemaConfig])

  const [changedForm, setChangedForm] = useState<SchemaFormState>()
  const [changedFields, setChangedFields] = useState<EnabledFields>()
  const form = changedForm ?? loadedForm
  const enabledFields = changedFields ?? loadedFields
  const filters = filtersOf(form, enabledFields)

  const schemaSave = useAutosave(800)
  const filterSave = useAutosave(600)
  const sentSchema = useRef<SchemaConfigBody>()
  const sentFilters = useRef<FilterField[]>()

  const saveSchema: typeof upsert.mutate = (...sent) => {
    sentSchema.current = sent[0]
    upsert.mutate(...sent)
  }

  function saveFilters(filter_fields: FilterField[]) {
    sentFilters.current = filter_fields
    upsertFilter.mutate({ filter_fields })
  }

  /** Sends again what was refused. */
  function retry() {
    if (upsert.isError) saveSchema(sentSchema.current!)
    if (upsertFilter.isError) saveFilters(sentFilters.current!)
  }

  useEffect(() => {
    if (!isKnown || !changedForm) return
    const body = bodyOf(changedForm)
    if (isSame(body, sentSchema.current ?? bodyOf(loadedForm))) schemaSave.forget()
    else schemaSave.later(() => saveSchema(body))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change is worth saving
  }, [changedForm])

  useEffect(() => {
    if (!isKnown || !(changedForm || changedFields)) return
    if (isSame(filters, sentFilters.current ?? filtersOf(loadedForm, loadedFields)))
      filterSave.forget()
    else filterSave.later(() => saveFilters(filters))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change is worth saving
  }, [changedForm, changedFields])

  function setForm(update: SetStateAction<SchemaFormState>) {
    setChangedForm((changed) => after(update, changed ?? loadedForm))
  }

  function updateForm(patch: Partial<SchemaFormState>) {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  function setEnabledFields(update: SetStateAction<EnabledFields>) {
    setChangedFields((changed) => after(update, changed ?? loadedFields))
  }

  /** For what somebody confirms: they may be on their way out. */
  function saveNow(patch: Partial<SchemaFormState>, options?: Parameters<typeof upsert.mutate>[1]) {
    const next = { ...form, ...patch }
    schemaSave.forget()
    setChangedForm(next)
    saveSchema(bodyOf(next), options)
  }

  /** The setup that was found, with the filters that still make sense or else its own. */
  function adopt(found: Discovery, options?: Parameters<typeof upsert.mutate>[1]) {
    const next = withFound(form, found.settings)
    const fields = filtersOf(next, enabledFields).length ? enabledFields : byRef(found.filters)
    filterSave.forget()
    setChangedFields(fields)
    saveFilters(filtersOf(next, fields))
    saveNow(next, options)
  }

  function toggleFilter(ref: string, label: string, icon: string) {
    setEnabledFields((prev) => {
      if (prev[ref]) {
        const next = { ...prev }
        delete next[ref]
        return next
      }
      return { ...prev, [ref]: { label, icon } }
    })
  }

  function handleDetect() {
    detect.mutate(form.eventsTable, {
      // The table stays the one that somebody chose: this only looks at its columns.
      onSuccess: ({ columns = [], suggestions, proposed_custom_properties: proposed = [] }) => {
        const nested = proposed.map(({ path, type }) => ({ name: path, type }))
        const all = new Map([...columns, ...nested].map((column) => [column.name, column]))
        if (columns.length) setDetectedColumns([...all.values()])

        const pending = SUGGESTIONS.flatMap(({ from, fieldKey, label }) => {
          const proposedColumn = suggestions[from]
          const isNew = proposedColumn && proposedColumn !== columnOf(form, fieldKey)
          return isNew ? [{ fieldKey, label, proposedColumn }] : []
        })
        setPendingDetections(pending)

        const mapped = mappedColumns(form)
        const known = new Set(form.customProps.map(({ path }) => path))
        const added = proposed
          .filter(({ path }) => !mapped.has(path) && !known.has(path))
          .map(({ name, path, type }) => withCategory({ id: randomId(), name, path, type }))
        if (proposed.length)
          setForm((prev) => ({
            ...prev,
            customProps: [...prev.customProps.filter(({ path }) => !mapped.has(path)), ...added],
          }))
        setFoundNothing(!pending.length && !added.length)
      },
    })
  }

  function acceptDetection(fieldKey: string) {
    updateForm(
      withColumns(
        form,
        pendingDetections.filter((one) => one.fieldKey === fieldKey)
      )
    )
    rejectDetection(fieldKey)
  }

  function rejectDetection(fieldKey: string) {
    setPendingDetections((prev) => prev.filter((one) => one.fieldKey !== fieldKey))
  }

  function acceptAllDetections() {
    saveNow(withColumns(form, pendingDetections))
    setPendingDetections([])
  }

  return {
    form,
    updateForm,
    setForm,
    saveNow,
    adopt,
    pendingDetections,
    setPendingDetections,
    detectedColumns,
    enabledFields,
    setEnabledFields,
    filters,
    toggleFilter,
    detect,
    foundNothing,
    handleDetect,
    acceptDetection,
    rejectDetection,
    acceptAllDetections,
    upsert,
    upsertFilter,
    retry,
  }
}
