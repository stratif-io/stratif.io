import type { UseQueryResult } from '@tanstack/react-query'
import { QueryError } from '@stratif-io/design-system'
import { useConnectionTest, useSchemaConfig } from '@/features/connections/hooks/useConnectionsData'
import { isTimeoutError } from '@/lib/api/semaphore'
import { useScope } from '../hooks/useScope'

export interface FailedProps {
  query: Pick<UseQueryResult, 'error' | 'refetch'>
  /** What has no answer, when it is not the question of the page. */
  title?: string
  className?: string
}

/** Why a question has no answer, and a way to ask it again. */
export function Failed({ query: { error, refetch }, title, className }: FailedProps) {
  const connection = useScope().connection ?? ''
  const { data: settings } = useSchemaConfig(connection)
  // Too long a question, or nobody to answer it: the warehouse is asked for something short.
  const isLate = isTimeoutError(error)
  const { status, reason } = useConnectionTest(connection, isLate)
  const isSilent = isLate && status === 'failed'
  return (
    <QueryError
      error={isSilent ? new Error(`Your warehouse does not answer: ${reason}`) : error}
      title={title}
      timeoutSeconds={settings?.query_timeout_seconds}
      onRetry={() => void refetch()}
      className={className}
    />
  )
}
