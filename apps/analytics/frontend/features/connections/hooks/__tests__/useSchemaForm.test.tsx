import { describe, it, expect, vi, beforeEach } from 'vitest'
import { migrateFilterFields } from '../../utils/migrateFilterFields'
import type { FilterField, SchemaConfig } from '@/types'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useSchemaForm } from '../useSchemaForm'

vi.mock('../useConnectionsData', () => ({
  useSchemaConfig: vi.fn(),
  useFilterConfig: vi.fn(),
  useUpsertSchemaConfig: vi.fn(),
  useUpsertFilterConfig: vi.fn(),
  useDetectSchema: vi.fn(),
}))

import {
  useSchemaConfig,
  useFilterConfig,
  useUpsertSchemaConfig,
  useUpsertFilterConfig,
  useDetectSchema,
} from '../useConnectionsData'

const mockSchema = {
  user_id_field: 'user_id',
  event_name_field: 'event_name',
  timestamp_field: 'created_at',
  events_table: 'public.events',
  session_timeout_minutes: 30,
  resurrection_window_days: 30,
  power_user_threshold_days: 4,
  custom_properties: [],
  email_field: null,
  first_name_field: null,
  last_name_field: null,
  date_of_birth_field: null,
  phone_field: null,
}

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useSchemaConfig).mockReturnValue({
    data: mockSchema,
    isLoading: false,
  } as unknown as ReturnType<typeof useSchemaConfig>)
  vi.mocked(useUpsertSchemaConfig).mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
    isSuccess: false,
    isError: false,
    error: null,
  } as unknown as ReturnType<typeof useUpsertSchemaConfig>)
  vi.mocked(useDetectSchema).mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
  } as unknown as ReturnType<typeof useDetectSchema>)
  vi.mocked(useFilterConfig).mockReturnValue({
    data: { filter_fields: [] },
    isLoading: false,
    isSuccess: true,
  } as unknown as ReturnType<typeof useFilterConfig>)
  vi.mocked(useUpsertFilterConfig).mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
  } as unknown as ReturnType<typeof useUpsertFilterConfig>)
})

describe('useSchemaForm', () => {
  it('initializes form from server schema config', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    expect(result.current.form.userIdField).toBe('user_id')
    expect(result.current.form.eventsTable).toBe('public.events')
  })

  it('updateForm merges patch into form state', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.updateForm({ userIdField: 'uid' })
    })
    expect(result.current.form.userIdField).toBe('uid')
  })

  it('detect creates pending detections for returned suggestions', () => {
    let detectCallback: ((data: unknown) => void) | undefined
    vi.mocked(useDetectSchema).mockReturnValue({
      mutate: vi.fn((_table: unknown, opts: { onSuccess?: (data: unknown) => void }) => {
        detectCallback = opts?.onSuccess
      }),
      isPending: false,
    } as unknown as ReturnType<typeof useDetectSchema>)

    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.handleDetect()
    })
    act(() => {
      detectCallback?.({
        suggestions: { user_id_field: 'uid', event_name_field: null, timestamp_field: null },
        proposed_custom_properties: [],
        events_table: 'public.events',
        columns: [
          { name: 'uid', type: 'string' },
          { name: 'event_name', type: 'string' },
        ],
      })
    })
    expect(result.current.pendingDetections).toHaveLength(1)
    expect(result.current.pendingDetections[0].fieldKey).toBe('userIdField')
    expect(result.current.pendingDetections[0].proposedColumn).toBe('uid')
  })

  it('detect merges nested paths from proposed_custom_properties into detectedColumns', () => {
    let detectCallback: ((data: unknown) => void) | undefined
    vi.mocked(useDetectSchema).mockReturnValue({
      mutate: vi.fn((_table: unknown, opts: { onSuccess?: (data: unknown) => void }) => {
        detectCallback = opts?.onSuccess
      }),
      isPending: false,
    } as unknown as ReturnType<typeof useDetectSchema>)

    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.handleDetect()
    })
    act(() => {
      detectCallback?.({
        suggestions: {},
        proposed_custom_properties: [
          { name: 'session_duration', path: 'properties.session_duration', type: 'number' },
          { name: 'plan', path: 'traits.plan', type: 'string' },
        ],
        events_table: 'public.events',
        columns: [
          { name: 'user_id', type: 'string' },
          { name: 'properties', type: 'json' },
        ],
      })
    })
    const colNames = result.current.detectedColumns.map((c) => c.name)
    expect(colNames).toContain('user_id')
    expect(colNames).toContain('properties')
    expect(colNames).toContain('properties.session_duration')
    expect(colNames).toContain('traits.plan')
  })

  it('acceptDetection applies the column and removes the pending detection', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.setPendingDetections([
        { fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' },
      ])
    })
    act(() => {
      result.current.acceptDetection('userIdField')
    })
    expect(result.current.form.userIdField).toBe('uid')
    expect(result.current.pendingDetections).toHaveLength(0)
  })

  it('rejectDetection removes the pending detection without changing form', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.setPendingDetections([
        { fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' },
      ])
    })
    act(() => {
      result.current.rejectDetection('userIdField')
    })
    expect(result.current.form.userIdField).toBe('user_id') // unchanged
    expect(result.current.pendingDetections).toHaveLength(0)
  })

  it('acceptDetection applies identity field to userIdentityFields', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.setPendingDetections([
        { fieldKey: 'email_field', label: 'Email', proposedColumn: 'email' },
      ])
    })
    act(() => {
      result.current.acceptDetection('email_field')
    })
    expect(result.current.form.userIdentityFields.email_field).toBe('email')
    expect(result.current.pendingDetections).toHaveLength(0)
  })

  it('acceptAllDetections applies multiple identity fields without dropping any', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.setPendingDetections([
        { fieldKey: 'email_field', label: 'Email', proposedColumn: 'email' },
        { fieldKey: 'phone_field', label: 'Phone', proposedColumn: 'phone_num' },
      ])
    })
    act(() => {
      result.current.acceptAllDetections()
    })
    expect(result.current.form.userIdentityFields.email_field).toBe('email')
    expect(result.current.form.userIdentityFields.phone_field).toBe('phone_num')
    expect(result.current.pendingDetections).toHaveLength(0)
  })

  it('setEnabledFields triggers upsertFilter even when filterConfig is null (new connection)', async () => {
    const upsertFilterMutate = vi.fn()
    vi.mocked(useFilterConfig).mockReturnValue({
      data: null,
      isLoading: false,
      isSuccess: true,
    } as unknown as ReturnType<typeof useFilterConfig>)
    vi.mocked(useUpsertFilterConfig).mockReturnValue({
      mutate: upsertFilterMutate,
      isPending: false,
    } as unknown as ReturnType<typeof useUpsertFilterConfig>)

    const { result } = renderHook(() => useSchemaForm('conn-new'), { wrapper })
    act(() => {
      result.current.setEnabledFields({ $user_id_field: { label: 'User ID', icon: 'Activity' } })
    })
    // Give the debounce timer a chance to fire
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700))
    })
    expect(upsertFilterMutate).toHaveBeenCalledWith({
      filter_fields: [{ ref: '$user_id_field', field: '', label: 'User ID', icon: 'Activity' }],
    })
  })

  it('defaults queryTimeoutSeconds and maxConcurrentQueries when not in schemaConfig', () => {
    vi.mocked(useSchemaConfig).mockReturnValue({
      data: undefined,
      isLoading: false,
    } as unknown as ReturnType<typeof useSchemaConfig>)
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    expect(result.current.form.queryTimeoutSeconds).toBe(10)
    expect(result.current.form.maxConcurrentQueries).toBe(5)
  })

  it('hydrates queryTimeoutSeconds and maxConcurrentQueries from schemaConfig', () => {
    vi.mocked(useSchemaConfig).mockReturnValue({
      data: { ...mockSchema, query_timeout_seconds: 42, max_concurrent_queries: 7 },
      isLoading: false,
    } as unknown as ReturnType<typeof useSchemaConfig>)
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    expect(result.current.form.queryTimeoutSeconds).toBe(42)
    expect(result.current.form.maxConcurrentQueries).toBe(7)
  })

  it('sends query_timeout_seconds and max_concurrent_queries on debounced save', async () => {
    const upsertMutate = vi.fn()
    vi.mocked(useUpsertSchemaConfig).mockReturnValue({
      mutate: upsertMutate,
      isPending: false,
      isSuccess: false,
      isError: false,
      error: null,
    } as unknown as ReturnType<typeof useUpsertSchemaConfig>)
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.updateForm({ queryTimeoutSeconds: 25, maxConcurrentQueries: 3 })
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900))
    })
    expect(upsertMutate).toHaveBeenCalledWith(
      expect.objectContaining({ query_timeout_seconds: 25, max_concurrent_queries: 3 })
    )
  })

  it('acceptAllDetections applies all pending detections', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.setPendingDetections([
        { fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' },
        { fieldKey: 'eventNameField', label: 'Event Name', proposedColumn: 'action' },
      ])
    })
    act(() => {
      result.current.acceptAllDetections()
    })
    expect(result.current.form.userIdField).toBe('uid')
    expect(result.current.form.eventNameField).toBe('action')
    expect(result.current.pendingDetections).toHaveLength(0)
  })

  it('enabledFields is keyed by ref after loading filterConfig', () => {
    vi.mocked(useFilterConfig).mockReturnValue({
      data: {
        filter_fields: [{ ref: 'abc-123', field: '', label: 'Country', icon: 'globe' }],
      },
      isLoading: false,
      isSuccess: true,
    } as unknown as ReturnType<typeof useFilterConfig>)
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    expect(result.current.enabledFields['abc-123']).toEqual({ label: 'Country', icon: 'globe' })
  })

  it('toggleFilter adds a ref key to enabledFields', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.toggleFilter('abc-123', 'Country', 'globe')
    })
    expect(result.current.enabledFields['abc-123']).toEqual({ label: 'Country', icon: 'globe' })
  })

  it('toggleFilter removes an existing ref key from enabledFields', () => {
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => {
      result.current.toggleFilter('abc-123', 'Country', 'globe')
    })
    act(() => {
      result.current.toggleFilter('abc-123', 'Country', 'globe')
    })
    expect(result.current.enabledFields['abc-123']).toBeUndefined()
  })

  it('filter hydration waits for schemaConfig before migrating', () => {
    // filterConfigLoaded = true but schemaConfig = undefined → migration must not run yet
    vi.mocked(useSchemaConfig).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as unknown as ReturnType<typeof useSchemaConfig>)
    vi.mocked(useFilterConfig).mockReturnValue({
      data: {
        filter_fields: [{ ref: '', field: 'user_id', label: 'User ID', icon: 'user' }],
      },
      isLoading: false,
      isSuccess: true,
    } as unknown as ReturnType<typeof useFilterConfig>)

    const { result, rerender } = renderHook(() => useSchemaForm('conn-1'), { wrapper })

    // schemaConfig not yet available — enabledFields should be empty
    expect(Object.keys(result.current.enabledFields)).toHaveLength(0)

    // Now schemaConfig arrives
    vi.mocked(useSchemaConfig).mockReturnValue({
      data: mockSchema,
      isLoading: false,
    } as unknown as ReturnType<typeof useSchemaConfig>)
    rerender()

    // Migration should now run and key by the system field ref
    expect(result.current.enabledFields['$user_id_field']).toEqual({
      label: 'User ID',
      icon: 'user',
    })
  })
})

describe('what useSchemaForm saves', () => {
  const PLAN = { id: 'p1', name: 'plan', path: 'traits.plan', type: 'string', category: 'user' }

  function open(schema: object = {}, filters: object[] = []) {
    const [saveSchema, saveFilters] = [vi.fn(), vi.fn()]
    vi.mocked(useSchemaConfig).mockReturnValue({
      data: { ...mockSchema, ...schema },
    } as unknown as ReturnType<typeof useSchemaConfig>)
    vi.mocked(useFilterConfig).mockReturnValue({
      data: { filter_fields: filters },
      isSuccess: true,
    } as unknown as ReturnType<typeof useFilterConfig>)
    vi.mocked(useUpsertSchemaConfig).mockReturnValue({
      mutate: saveSchema,
    } as unknown as ReturnType<typeof useUpsertSchemaConfig>)
    vi.mocked(useUpsertFilterConfig).mockReturnValue({
      mutate: saveFilters,
    } as unknown as ReturnType<typeof useUpsertFilterConfig>)
    const { result, unmount } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    return { form: result, close: unmount, saveSchema, saveFilters }
  }
  const savedFilters = (save: ReturnType<typeof vi.fn>) =>
    save.mock.lastCall?.[0].filter_fields.map(({ ref }: FilterField) => ref)

  it('nothing, until something changes', () => {
    const { close, saveSchema, saveFilters } = open(
      { custom_properties: [{ ...PLAN, category: null }] },
      [{ ref: '', field: 'traits.plan', label: 'Plan', icon: '' }]
    )
    close()
    expect(saveSchema).not.toHaveBeenCalled()
    expect(saveFilters).not.toHaveBeenCalled()
  })

  it('the last change at once, when the page is left', () => {
    const { form, close, saveSchema, saveFilters } = open()
    act(() => form.current.updateForm({ userIdField: 'uid' }))
    act(() => form.current.toggleFilter('$user_id_field', 'User ID', 'Activity'))
    expect(saveSchema).not.toHaveBeenCalled()
    close()
    expect(saveSchema).toHaveBeenCalledTimes(1)
    expect(saveSchema.mock.lastCall?.[0]).toMatchObject({ user_id_field: 'uid' })
    expect(savedFilters(saveFilters)).toEqual(['$user_id_field'])
  })

  it('nothing, when a change is taken back', () => {
    const { form, close, saveSchema } = open()
    act(() => form.current.updateForm({ userIdField: 'uid' }))
    act(() => form.current.updateForm({ userIdField: 'user_id' }))
    close()
    expect(saveSchema).not.toHaveBeenCalled()
  })

  it('a property once it has a column, under the name of the column if it has none', () => {
    const { form, close, saveSchema } = open()
    const blank = { id: 'p2', name: '', path: '', type: 'string' as const }
    act(() => form.current.updateForm({ customProps: [blank] }))
    act(() => form.current.updateForm({ customProps: [blank, { ...blank, path: 'traits.plan' }] }))
    close()
    expect(saveSchema.mock.lastCall?.[0].custom_properties).toEqual([
      { ...blank, path: 'traits.plan', name: 'plan' },
    ])
  })

  it('no filter on a property that was removed', () => {
    const { form, close, saveFilters } = open({ custom_properties: [PLAN] }, [
      { ref: 'p1', label: 'Plan', icon: '' },
      { ref: '$user_id_field', label: 'User ID', icon: '' },
    ])
    expect(form.current.filters.map(({ label }) => label)).toEqual(['Plan', 'User ID'])
    act(() => form.current.updateForm({ customProps: [] }))
    expect(form.current.filters.map(({ label }) => label)).toEqual(['User ID'])
    close()
    expect(savedFilters(saveFilters)).toEqual(['$user_id_field'])
  })

  it('no filter on a field that has no column any more', () => {
    const { form, close, saveFilters } = open({ email_field: 'traits.email' }, [
      { ref: '$email_field', label: 'Email', icon: '' },
    ])
    act(() =>
      form.current.updateForm({
        userIdentityFields: { ...form.current.form.userIdentityFields, email_field: null },
      })
    )
    close()
    expect(savedFilters(saveFilters)).toEqual([])
  })

  it('no filter on the time, which is always in a question', () => {
    const { form, close, saveFilters } = open({}, [
      { ref: '$timestamp_field', label: 'Timestamp', icon: '' },
    ])
    expect(form.current.filters).toEqual([])
    act(() => form.current.toggleFilter('$user_id_field', 'User ID', 'Activity'))
    close()
    expect(savedFilters(saveFilters)).toEqual(['$user_id_field'])
  })

  it('the settings of a connection that had none', () => {
    vi.mocked(useSchemaConfig).mockReturnValue({
      data: null,
    } as unknown as ReturnType<typeof useSchemaConfig>)
    const save = vi.fn()
    vi.mocked(useUpsertSchemaConfig).mockReturnValue({
      mutate: save,
    } as unknown as ReturnType<typeof useUpsertSchemaConfig>)
    const { result, unmount } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => result.current.updateForm({ userIdField: 'uid' }))
    unmount()
    expect(save.mock.lastCall?.[0]).toMatchObject({ user_id_field: 'uid' })
  })

  it('at once, what somebody confirms', () => {
    const { form, close, saveSchema } = open()
    const onSuccess = vi.fn()
    act(() => form.current.saveNow({ eventsTable: 'public.orders' }, { onSuccess }))
    expect(saveSchema).toHaveBeenCalledWith(
      expect.objectContaining({ events_table: 'public.orders', user_id_field: 'user_id' }),
      { onSuccess }
    )
    close()
    expect(saveSchema).toHaveBeenCalledTimes(1)
  })
})

describe('what a detection finds', () => {
  function detect(answer: object) {
    vi.mocked(useDetectSchema).mockReturnValue({
      mutate: (_: string, { onSuccess }: { onSuccess: (answer: object) => void }) =>
        onSuccess(answer),
    } as unknown as ReturnType<typeof useDetectSchema>)
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    act(() => result.current.handleDetect())
    return result.current
  }

  it('leaves out what is mapped already', () => {
    const { pendingDetections, foundNothing } = detect({
      suggestions: { user_id_field: 'user_id', event_name_field: 'action' },
    })
    expect(pendingDetections).toEqual([
      { fieldKey: 'eventNameField', label: 'Event name', proposedColumn: 'action' },
    ])
    expect(foundNothing).toBe(false)
  })

  it('can be properties alone', () => {
    const { form, foundNothing } = detect({
      suggestions: {},
      proposed_custom_properties: [{ name: 'plan', path: 'traits.plan', type: 'string' }],
    })
    expect(form.customProps).toEqual([expect.objectContaining({ path: 'traits.plan' })])
    expect(foundNothing).toBe(false)
  })

  it('can be nothing', () => {
    const { pendingDetections, foundNothing } = detect({
      suggestions: { user_id_field: 'user_id' },
      proposed_custom_properties: [{ name: 'user_id', path: 'user_id', type: 'string' }],
    })
    expect(pendingDetections).toEqual([])
    expect(foundNothing).toBe(true)
  })
})

describe('the category of a property', () => {
  it('is the one that the questions use, when nobody chose', () => {
    vi.mocked(useSchemaConfig).mockReturnValue({
      data: {
        ...mockSchema,
        custom_properties: [
          { id: 'p1', name: 'country', path: 'context.country', type: 'string', category: null },
          { id: 'p2', name: 'plan', path: 'traits.plan', type: 'string', category: 'user' },
          { id: 'p3', name: 'template', path: 'properties.template', type: 'string' },
        ],
      },
    } as unknown as ReturnType<typeof useSchemaConfig>)
    const { result } = renderHook(() => useSchemaForm('conn-1'), { wrapper })
    expect(result.current.form.customProps.map(({ category }) => category)).toEqual([
      'geography',
      'user',
      'other',
    ])
  })
})

const baseSchema: SchemaConfig = {
  id: 'schema-1',
  connection_id: 'conn-1',
  user_id_field: 'user_id',
  event_name_field: 'event_name',
  timestamp_field: 'created_at',
  events_table: 'public.events',
  custom_properties: [],
  session_timeout_minutes: 30,
  updated_at: '2024-01-01T00:00:00Z',
}

describe('migrateFilterFields', () => {
  it('passes through already-migrated entries', () => {
    const ff: FilterField[] = [{ ref: 'abc-123', field: '', label: 'Country', icon: 'globe' }]
    const result = migrateFilterFields(ff, baseSchema)
    expect(result).toEqual(ff)
  })

  it('migrates legacy entry matching a custom property by path', () => {
    const schema: SchemaConfig = {
      ...baseSchema,
      custom_properties: [
        { id: 'abc-123', name: 'Country', path: 'context.country', type: 'string' },
      ],
    }
    const ff: FilterField[] = [
      { ref: '', field: 'context.country', label: 'Country', icon: 'globe' },
    ]
    const result = migrateFilterFields(ff, schema)
    expect(result).toEqual([{ ref: 'abc-123', field: '', label: 'Country', icon: 'globe' }])
  })

  it('migrates legacy entry matching a system field by value', () => {
    const ff: FilterField[] = [{ ref: '', field: 'user_id', label: 'User ID', icon: 'user' }]
    const result = migrateFilterFields(ff, baseSchema)
    expect(result).toEqual([{ ref: '$user_id_field', field: '', label: 'User ID', icon: 'user' }])
  })

  it('drops orphaned entries with no match', () => {
    const ff: FilterField[] = [{ ref: '', field: 'nonexistent', label: 'X', icon: 'x' }]
    const result = migrateFilterFields(ff, baseSchema)
    expect(result).toEqual([])
  })
})
