import { useQuery } from '@tanstack/react-query'
import { useLocation, useSearchParams } from 'react-router-dom'
import { joined } from '@/features/analytics/funnel/steps'
import { useSteps } from '@/features/analytics/funnel/hooks/useSteps'
import { useSchemaConfig } from '@/features/connections/hooks/useConnectionsData'
import { useScope } from '@/features/question/hooks/useScope'
import { useProperties } from '@/features/question/hooks/useWarehouse'
import { fetchUserList } from '@/lib/api'
import type { Property } from '@/lib/conditions'
import { QUERY_STALE_TIME } from '@/lib/constants'
import type { ApiParameter } from '@/types'
import { valuesIn } from '../path'
import { COMMON, type Address } from '../reference'

export interface Given extends ApiParameter {
  /** What the program sends. Nothing when it does not have to say it, or when we look for it. */
  value?: string
  /** The question makes no sense without it. */
  isNeeded: boolean
}

/** Somebody, for the addresses that are about one person. */
function useSomebody(enabled: boolean) {
  const { connection } = useScope()
  return useQuery({
    queryKey: ['somebody', connection],
    queryFn: () => fetchUserList({ connection_id: connection ?? undefined, limit: 1 }),
    enabled: enabled && Boolean(connection),
    staleTime: QUERY_STALE_TIME.never,
  }).data?.data[0]?.user_id
}

const TELLING = ['marketing', 'geography', 'device']
/** The property that separates people best. */
const best = (properties: Property[]) =>
  TELLING.flatMap((kind) => properties.filter(({ category }) => category === kind))[0]

/**
 * What a program sends to an address: the scope of the page, the words that somebody chose, and
 * for the others one that makes sense here, so that each address answers at once.
 */
export function useValues(address: Address) {
  const { asked, connection } = useScope()
  const { pathname } = useLocation()
  const [chosen] = useSearchParams()
  const inPath = valuesIn(pathname, address)
  const { data: setup } = useSchemaConfig(connection ?? '')
  const { steps } = useSteps()
  const property = best(useProperties())
  const parameters = address.route.parameters ?? []
  const somebody = useSomebody(parameters.some(({ name }) => name === 'user_id'))

  const common: Record<string, string | undefined> = {
    ...asked,
    filters: Object.keys(asked.filters).length ? JSON.stringify(asked.filters) : undefined,
  }
  const events = parameters.filter(({ schema }) => schema.format === 'event')
  const usual = (parameter: ApiParameter) => {
    const { name, schema } = parameter
    // Somebody who copies what changes a connection has to say which one.
    if (name === 'conn_id') return address.method === 'GET' ? (connection ?? undefined) : undefined
    if (name === 'user_id') return somebody
    if (name === 'table') return setup?.events_table
    if (schema.format === 'events') return steps?.length ? joined(steps) : undefined
    if (schema.format === 'property') return property?.name
    // People do the first event, then the last one.
    if (schema.format === 'event') return steps?.at(parameter === events[0] && events[1] ? 0 : -1)
    return schema.examples ? String(schema.examples[0]) : schema.enum?.[0]
  }

  const given = parameters.map((parameter): Given => {
    const { name, required = false, schema } = parameter
    if (COMMON.includes(name)) return { ...parameter, value: common[name], isNeeded: false }
    // An event of the shops of others, "Purchase", is not a default.
    const isNeeded = required || (schema.format === 'event' && 'default' in schema)
    const value = chosen.get(name) ?? inPath[name] ?? (isNeeded ? usual(parameter) : undefined)
    return { ...parameter, value: value || undefined, isNeeded }
  })
  // First what is its own, then what every question takes.
  const rank = ({ name }: Given) => COMMON.indexOf(name)
  return given.sort((a, b) => rank(a) - rank(b))
}
