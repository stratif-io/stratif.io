import type { IconName } from '@stratif-io/design-system'
import categories from '@/config/dimension-categories.json'
import { valueName, type Property } from '@/lib/conditions'
import { iconOf } from '@/lib/icons'
import { capital } from '@/lib/words'

export interface Trait {
  label: string
  value: string
  icon?: IconName
  /** The kind of property it is. */
  category: string
}
type Row = Record<string, unknown>

const isKnown = (value: unknown) => value !== undefined && value !== null && value !== ''
const plain = (value: unknown) => (typeof value === 'object' ? JSON.stringify(value) : value)
const ORDER = categories.map(({ id }) => id)

/** The properties we have a name for, one kind after the other. */
export function traitsOf(known: Property[], row: Row): Trait[] {
  return known
    .map((property) => {
      const { name, id, label, category } = property
      return { property, value: row[name] ?? (id && row[id]), label: capital(label), category }
    })
    .filter(({ value }) => isKnown(value))
    .map(({ property, value, ...trait }) => ({
      ...trait,
      value: valueName(property, plain(value)),
      icon: iconOf(property, value),
    }))
    .sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category))
}

/** The same, then all the rest under the names of the warehouse. */
export function everythingIn(known: Property[], row: Row): Trait[] {
  const names = new Set(known.flatMap(({ name, id }) => [name, id]))
  const others = Object.entries(row)
    .filter(([name, value]) => !names.has(name) && isKnown(value))
    .map(([name, value]) => ({ label: name, value: String(plain(value)), category: 'other' }))
  return [...traitsOf(known, row), ...others]
}
