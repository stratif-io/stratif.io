import type { UseQueryResult } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { QueryError } from '@stratif-io/design-system'
import { canBeAsleep } from '@/features/connections/engines'
import {
  useConnections,
  useConnectionTest,
  useSchemaConfig,
} from '@/features/connections/hooks/useConnectionsData'
import { NoWarehouse } from '@/lib/api'
import { isTimeoutError } from '@/lib/api/semaphore'
import { useScope } from '../hooks/useScope'

export interface FailedProps {
  query: Pick<UseQueryResult, 'error' | 'refetch'>
  /** What has no answer, when it is not the question of the page. */
  title?: string
  className?: string
}

/** Why a question has no answer, and a way to ask it again, or to repair the connection. */
export function Failed({ query: { error, refetch }, title, className }: FailedProps) {
  const navigate = useNavigate()
  const connection = useScope().connection ?? ''
  const { data: settings } = useSchemaConfig(connection)
  const engine = useConnections().data?.find(({ id }) => id === connection)?.db_type
  const isAsleep = canBeAsleep(engine)
  // Too long a question, or nobody to answer it: the warehouse is asked for something short.
  // One that wakes up would be late for that too.
  const isLate = isTimeoutError(error) && Boolean(engine) && !isAsleep
  const { status, reason } = useConnectionTest(connection, isLate)
  const why = isLate && status === 'failed' ? new NoWarehouse(reason) : error
  const isGone = why instanceof NoWarehouse
  const repair = () => navigate(`/connections/${connection}`)
  return (
    <QueryError
      error={why}
      title={isGone ? 'Your warehouse does not answer' : title}
      next={isGone ? { label: 'Check the connection', onSelect: repair } : undefined}
      timeoutSeconds={settings?.query_timeout_seconds}
      canBeAsleep={isAsleep}
      onRetry={() => void refetch()}
      className={className}
    />
  )
}
