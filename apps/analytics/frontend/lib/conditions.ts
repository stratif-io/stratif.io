import type { DimensionOption, FilterField } from '@/types'
import { categoryOf } from './categories'
import { inPlace } from './words'

/** Something a question can be about: "in France", "on mobile", "with plan Team". */
export interface Property {
  /** What the server calls it. */
  name: string
  /** What the sentence calls it. */
  label: string
  category: string
  /** The addresses of older versions use this one. */
  id?: string
  /** Its place among the filters chosen for this connection. */
  filter?: number
  /** Only a condition of the page knows it: the setup does not have it, or no longer. */
  isLost?: boolean
}

export interface Condition {
  property: Property
  values: string[]
}

/** A field as the address and the server take it: "France|Germany". */
export type Filters = Record<string, string | null>

const TIME = ['date', 'week', 'month', 'quarter', 'year', 'hour_bucket', 'hour', 'day_of_week']
const LABELS: Record<string, string> = { event_name: 'event', user_id: 'person' }
const SYSTEM: Record<string, string> = {
  $event_name_field: 'event_name',
  $user_id_field: 'user_id',
}
/** How many filters of the connection are in every sentence, even before they have a value. */
export const ALWAYS_SAID = 2

const INITIALS = /\b(api|id|ip|os|sdk|url|utm)\b/g

/** "Device Type" in a sentence: "device type". "MRR" stays, and "Os" becomes "OS". */
export const inSentence = (label: string) =>
  label
    .replace(/\b[A-Z][a-z]+/g, (word) => word.toLowerCase())
    .replace(INITIALS, (word) => word.toUpperCase())

export function propertiesFrom({
  dimensions,
  custom = [],
  filters = [],
}: {
  dimensions: DimensionOption[]
  custom?: { id?: string; name: string }[]
  filters?: Pick<FilterField, 'ref' | 'label' | 'field'>[]
}): Property[] {
  const idOf = new Map(custom.map((property) => [property.name, property.id]))
  const nameOf = new Map(custom.map((property) => [property.id, property.name]))
  const chosen = filters
    .filter((filter) => filter.ref !== '$timestamp_field')
    .map((filter) => ({
      label: filter.label,
      name: nameOf.get(filter.ref) ?? SYSTEM[filter.ref] ?? (filter.ref || filter.field),
    }))

  const known = dimensions.filter((dimension) => !TIME.includes(dimension.value))
  const missing = chosen
    .filter(({ name }) => !known.some((dimension) => dimension.value === name))
    .map(({ name, label }) => ({ value: name, label, category: 'user' }))

  return [...known, ...missing].map((dimension) => {
    const name = dimension.value
    const filter = chosen.findIndex((one) => one.name === name)
    const id = idOf.get(name)
    return {
      name,
      label: LABELS[name] ?? inSentence(chosen[filter]?.label ?? dimension.label),
      category: categoryOf(dimension),
      ...(id && { id }),
      ...(filter >= 0 && { filter }),
    }
  })
}

/** The property of an address, even before we know them all. */
export const propertyNamed = (name: string, known: Property[]): Property =>
  known.find((property) => property.name === name) ?? {
    name,
    label: name.replace(/_/g, ' '),
    category: 'other',
  }

/** What the conditions of a page are about, and the warehouse does not have. */
export const lostIn = (filters: Filters, known: Property[]): Property[] =>
  Object.keys(filters)
    .filter((name) => filters[name] && !known.some((one) => one.name === name || one.id === name))
    .map((name) => ({ ...propertyNamed(name, known), isLost: true }))

function plural(word: string): string {
  if (word === 'person') return 'people'
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`
  return /(s|x|z|ch|sh)$/i.test(word) ? `${word}es` : `${word}s`
}

export const allOf = (label: string) => `all ${plural(label)}`

const COUNTRIES = new Intl.DisplayNames('en', { type: 'region' })
/** The library that Umami and others use to tell them apart has words of its own. */
const BROWSERS: Record<string, string> = {
  chrome: 'Chrome',
  'chromium-webview': 'Chrome (in an app)',
  crios: 'Chrome (iOS)',
  edge: 'Edge (old)',
  'edge-chromium': 'Edge',
  'edge-ios': 'Edge (iOS)',
  facebook: 'Facebook',
  firefox: 'Firefox',
  fxios: 'Firefox (iOS)',
  instagram: 'Instagram',
  ios: 'Safari (iOS)',
  'ios-webview': 'Safari (in an app)',
  opera: 'Opera',
  'opera-mini': 'Opera Mini',
  safari: 'Safari',
  samsung: 'Samsung Internet',
  yandexbrowser: 'Yandex',
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The event says nothing of this property. */
export const isMissing = (value: unknown) => value === null || value === undefined || value === ''

/** A value as people read it. */
export function valueName({ name, label }: Property, value: unknown): string {
  if (isMissing(value)) return /referr?(er|ing)/i.test(name) ? 'direct or unknown' : `no ${label}`
  const text = String(value)
  if (name === 'day_of_week') return DAYS[Number(value)] ?? text
  if (name === 'hour') return `${text}:00`
  if (/browser/i.test(name)) return BROWSERS[text] ?? text
  return /country/i.test(name) && /^[A-Z]{2}$/.test(text) ? (COUNTRIES.of(text) ?? text) : text
}

/** "the United States", "a laptop": a value in a sentence. */
export function withArticle(value: string): string {
  if (/^(United |Netherlands|Philippines)/.test(value)) return `the ${value}`
  return /^(laptop|tablet|phone|computer|tv|watch)$/i.test(value) ? `a ${value}` : value
}

/** The small word in front of a kind of property. */
const BEFORE: Record<string, string> = { geography: 'in', device: 'on', marketing: 'from' }

/** A condition in the sentence: a small word, then the ones that can change. */
export function saidValues(
  property: Property,
  values: string[]
): { before: string; words: string } {
  const { name, label, category } = property
  const names = values.map((value) => inPlace(withArticle(valueName(property, value))))
  const some = values.length > 2 ? `${values.length} ${plural(label)}` : names.join(' or ')
  if (name === 'user_id') return { before: 'by', words: some || 'anybody' }
  if (name === 'event_name' && some) return { before: 'only', words: some }

  const before = BEFORE[category]
  if (before === 'in' || before === 'on') return { before, words: some || allOf(label) }
  if (!some) return { before: before ?? 'with', words: `any ${label}` }
  if (before || values.length > 2) return { before: before ?? 'with', words: some }
  return { before: `with ${label}`, words: some }
}

/** "plan Team", "“is member” true": the name of a yes or a no is a sentence of its own. */
export const labelled = (property: Property, value: string) =>
  `${/^(true|false)$/i.test(value) ? `“${property.label}”` : property.label} ${saidValues(property, [value]).words}`

/** What the sentence says: the first filters of the connection, and all that has a value. */
export function conditionsOf(properties: Property[], filters: Filters): Condition[] {
  const last = properties.length
  return properties
    .map((property) => {
      const value = filters[property.name] ?? (property.id && filters[property.id])
      return { property, values: value ? value.split('|') : [] }
    })
    .filter(({ property, values }) => values.length > 0 || (property.filter ?? last) < ALWAYS_SAID)
    .sort((a, b) => (a.property.filter ?? last) - (b.property.filter ?? last))
}

export function withCondition(filters: Filters, property: Property, values: string[]): Filters {
  const others = Object.entries(filters).filter(
    ([key]) => key !== property.name && key !== property.id
  )
  return Object.fromEntries(values.length ? [[property.name, values.join('|')], ...others] : others)
}
