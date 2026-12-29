import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { colourAt, colourOf } from '@stratif-io/design-system'
import { format, subDays } from 'date-fns'
import { useFilterConfig, useSchemaConfig } from '@/features/connections/hooks/useConnectionsData'
import { fetchPivot, fetchPivotOptions } from '@/lib/api'
import { lostIn, propertiesFrom, valueName, type Property } from '@/lib/conditions'
import { QUERY_STALE_TIME } from '@/lib/constants'
import { MOST_DAYS } from '@/lib/history'
import { iconOf } from '@/lib/icons'
import { earlier } from '@/lib/period'
import { useScope } from './useScope'

/** What we know of a warehouse before any question: its properties, its events, its days. */

export const daysAgo = (days: number) => format(subDays(new Date(), days), 'yyyy-MM-dd')
const about = (querySnippet: string) => ({
  meta: { cardName: 'Your events', querySnippet, auxiliary: true },
})

export function usePivotOptions() {
  const { connection } = useScope()
  return useQuery({
    queryKey: ['pivot-options', connection],
    queryFn: () => fetchPivotOptions(connection ?? undefined, about('their properties')),
    enabled: Boolean(connection),
    staleTime: QUERY_STALE_TIME.default,
  })
}

/** What a condition can be about, and what those of the page are about, even when it is gone. */
export function useConditions() {
  const { connection, filters: asked } = useScope()
  const { data: options } = usePivotOptions()
  const { data: filters } = useFilterConfig(connection ?? '')
  const { data: schema } = useSchemaConfig(connection ?? '')
  return useMemo(() => {
    const known = propertiesFrom({
      dimensions: options?.dimensions ?? [],
      custom: schema?.custom_properties,
      filters: filters?.filter_fields,
    })
    return options && schema !== undefined ? [...known, ...lostIn(asked, known)] : known
  }, [options, filters, schema, asked])
}

/** What a question can be about: who people are is only good for a condition, no page shows it. */
export function useProperties() {
  const known = useConditions()
  return useMemo(
    () => known.filter(({ name, isLost }) => !isLost && !name.startsWith('$')),
    [known]
  )
}

export const EVENT: Property = { name: 'event_name', label: 'event', category: 'event' }

/** What every event has too, for the pages that separate events by it. */
export const TIMES: Property[] = [
  { name: 'day_of_week', label: 'day of the week', category: 'time' },
  { name: 'hour', label: 'hour of the day', category: 'time' },
]

export interface Value {
  /** As people read it. */
  name: string
  events: number
  people: number
}

const MOST = 200 // of a property. An event can always be found by its name

/** The values of a property, the most common of the last twelve months first. */
function useValues(property: Property | null) {
  const { connection } = useScope()
  const start_date = daysAgo(365)
  return useQuery({
    queryKey: ['values', connection, property?.name, start_date],
    queryFn: async () => {
      const ask = (start_date?: string) =>
        fetchPivot(
          {
            row_dimensions: [property!.name],
            measures: ['count_events', 'unique_users'],
            start_date,
            limit: property!.name === EVENT.name ? undefined : MOST,
            connection_id: connection ?? undefined,
          },
          about(`the most common values of ${property!.name}`)
        )
      const answer = await ask(start_date)
      return answer.data.length ? answer : ask() // an old export has nothing this recent
    },
    select: ({ data }): Value[] =>
      data.map((row) => ({
        name: valueName(property!, row[property!.name]),
        events: Number(row.count_events),
        people: Number(row.unique_users),
      })),
    enabled: Boolean(connection && property),
    staleTime: QUERY_STALE_TIME.never,
  })
}

export const useEvents = () => useValues(EVENT)

/**
 * The colour of each value of a property: the one of its logo, or of its rank when it has none. It
 * follows the value, not its place in this answer: a condition that takes some values away does not
 * paint the others again. Events are ranked by how often they happen, and the rest by people, since
 * a robot can send more events than a country.
 */
export function usePaint(property: Property | null) {
  const { data } = useValues(property)
  const by = property?.name === EVENT.name ? 'events' : 'people'
  return useMemo(() => {
    const ranked = [...(data ?? [])].sort((a, b) => b[by] - a[by])
    const ranks = new Map(ranked.map(({ name }, rank) => [name, rank]))
    return (name: string) =>
      (property && colourOf(iconOf(property, name))) ?? colourAt(ranks.get(name) ?? -1)
  }, [data, by, property])
}

/** How many events there were each day, for two years. */
export function useDays() {
  const { connection } = useScope()
  const start_date = daysAgo(MOST_DAYS - 1)
  return useQuery({
    queryKey: ['days', connection, start_date],
    queryFn: () =>
      fetchPivot(
        {
          row_dimensions: ['date'],
          measures: ['count_events'],
          start_date,
          connection_id: connection ?? undefined,
        },
        about('how many each day')
      ),
    select: ({ data }) =>
      new Map(data.map((row) => [String(row.date).slice(0, 10), Number(row.count_events)])),
    enabled: Boolean(connection),
    staleTime: QUERY_STALE_TIME.never,
  })
}

/** The same question about the period before, when the warehouse has all of that period. */
export function useEarlier() {
  const { period, askedBefore } = useScope()
  const { data: days, isLoading } = useDays()
  const first = [...(days?.keys() ?? [])].sort()[0]
  const isCovered = period && first && first <= format(earlier(period).from, 'yyyy-MM-dd')
  return { isLoading, asked: isCovered ? askedBefore : null }
}
