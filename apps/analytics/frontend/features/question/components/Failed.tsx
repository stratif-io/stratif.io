import type { UseQueryResult } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { QueryError } from '@stratif-io/design-system'
import { canBeAsleep } from '@/features/connections/engines'
import {
  useConnections,
  useConnectionTest,
  useSchemaConfig,
} from '@/features/connections/hooks/useConnectionsData'
import { NoSetup, NoWarehouse } from '@/lib/api'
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
  const onSelect = () => navigate(`/connections/${connection}`)
  let repair
  if (why instanceof NoWarehouse)
    repair = { title: 'Your warehouse does not answer', label: 'Check the connection' }
  if (why instanceof NoSetup)
    repair = { title: 'This connection is not set up yet', label: 'Open its setup' }
  return (
    <QueryError
      error={why}
      title={repair?.title ?? title}
      next={repair && { label: repair.label, onSelect }}
      timeoutSeconds={settings?.query_timeout_seconds}
      canBeAsleep={isAsleep}
      onRetry={() => void refetch()}
      className={className}
    />
  )
}
