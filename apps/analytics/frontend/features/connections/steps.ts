import type { SchemaConfig } from '@/types'
import type { SchemaFormState } from './utils/schema'

export const STEPS = [
  { id: 'credentials', label: 'Credentials' },
  { id: 'table', label: 'Table' },
  { id: 'fieldmap', label: 'Field map' },
  { id: 'advanced', label: 'Advanced' },
] as const

export type ConnectionStep = (typeof STEPS)[number]['id']

/** The step of the address, or else the first one that has something left to do. */
export function stepAt(
  address: string | undefined,
  saved?: Pick<SchemaConfig, 'events_table'> | null
): ConnectionStep {
  const asked = STEPS.find(({ id }) => id === address)
  if (asked) return asked.id
  if (!saved) return 'credentials'
  return saved.events_table ? 'fieldmap' : 'table'
}

type Settings = Pick<
  SchemaFormState,
  'eventsTable' | 'userIdField' | 'eventNameField' | 'timestampField'
>

export function stepsDone(settings: Settings, isConnected: boolean): ConnectionStep[] {
  const { eventsTable, userIdField, eventNameField, timestampField } = settings
  const isDone: Partial<Record<ConnectionStep, boolean>> = {
    credentials: isConnected || !!eventsTable,
    table: !!eventsTable,
    fieldmap: !!(eventsTable && userIdField && eventNameField && timestampField),
  }
  return STEPS.map(({ id }) => id).filter((id) => isDone[id])
}
