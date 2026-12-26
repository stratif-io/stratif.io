import type { WordOption } from '@stratif-io/design-system'
import type { Property } from '@/lib/conditions'
import { lookOf } from '@/lib/icons'

/** A property, in the menu of a word. */
export const optionOf = (property: Property): WordOption => ({
  value: property.name,
  label: property.label,
  icon: lookOf(property),
})
