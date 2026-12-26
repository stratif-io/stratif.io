import type { UseQueryResult } from '@tanstack/react-query'
import { QueryError } from '@stratif-io/design-system'
import { canBeAsleep } from '@/features/connections/engines'
import { useConnections, useSchemaConfig } from '@/features/connections/hooks/useConnectionsData'
import { useScope } from '../hooks/useScope'

export interface FailedProps {
  query: Pick<UseQueryResult, 'error' | 'refetch'>
  className?: string
}

/** Why a question has no answer, and a way to ask it again. */
export function Failed({ query: { error, refetch }, className }: FailedProps) {
  const { connection } = useScope()
  const { data: settings } = useSchemaConfig(connection ?? '')
  const engine = useConnections().data?.find(({ id }) => id === connection)?.db_type
  return (
    <QueryError
      error={error}
      timeoutSeconds={settings?.query_timeout_seconds}
      canBeAsleep={canBeAsleep(engine)}
      onRetry={() => void refetch()}
      className={className}
    />
  )
}
