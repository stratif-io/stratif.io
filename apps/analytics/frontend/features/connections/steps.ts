import type { SchemaConfig } from '@/types'
import type { SchemaFormState } from './utils/schema'

export const STEPS = [
  { id: 'credentials', label: 'Credentials' },
  { id: 'events', label: 'Events' },
  { id: 'fieldmap', label: 'Field map' },
  { id: 'advanced', label: 'Advanced' },
] as const

export type ConnectionStep = (typeof STEPS)[number]['id']

/** The step of the address, or else the first one that has something left to do. */
export function stepAt(
  address: string | undefined,
  saved?: Pick<SchemaConfig, 'events_table' | 'events_query'> | null
): ConnectionStep {
  const asked = STEPS.find(({ id }) => id === address)
  if (asked) return asked.id
  if (!saved) return 'credentials'
  return saved.events_table || saved.events_query ? 'fieldmap' : 'events'
}

type Settings = Pick<
  SchemaFormState,
  'eventsTable' | 'eventsQuery' | 'userIdField' | 'eventNameField' | 'timestampField'
>

export function stepsDone(settings: Settings, isConnected: boolean): ConnectionStep[] {
  const { eventsTable, eventsQuery, userIdField, eventNameField, timestampField } = settings
  const events = eventsTable || eventsQuery
  const isDone: Partial<Record<ConnectionStep, boolean>> = {
    credentials: isConnected || !!events,
    events: !!events,
    fieldmap: !!(events && userIdField && eventNameField && timestampField),
  }
  return STEPS.map(({ id }) => id).filter((id) => isDone[id])
}
