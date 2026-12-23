import type { Property } from '@/lib/conditions'
import type { Event } from '@/types'

/** What every event has. The server can sort by these, and by nothing else. */
export const FIRST = ['timestamp', 'event_name', 'user_id']
const USUAL = 4 // properties, before somebody picks them

const othersOf = (properties: Property[]) => properties.filter(({ name }) => !FIRST.includes(name))
const namesOf = (properties: Property[]) => properties.map(({ name }) => name)

export const columnsOf = (properties: Property[]) => [...FIRST, ...namesOf(othersOf(properties))]

/** What an event says first: the properties with a filter, then one of each other kind. */
export function usualColumns(properties: Property[]): string[] {
  const others = othersOf(properties)
  const chosen = others.filter(({ filter }) => filter !== undefined)
  const kinds = new Set(chosen.map(({ category }) => category))
  const kindred = others.filter(({ category }) => !kinds.has(category) && kinds.add(category))
  const usual = [...new Set([...chosen, ...kindred, ...others])].slice(0, USUAL)
  return [...FIRST, ...namesOf(others.filter((property) => usual.includes(property)))]
}

/** What the warehouse has in a column of this event. */
export function cellOf(event: Event, column: string, properties: Property[]): string | number {
  const id = properties.find(({ name }) => name === column)?.id
  const value = FIRST.includes(column)
    ? event[column as keyof Event]
    : (event.properties[column] ?? (id && event.properties[id]))
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return value
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}
