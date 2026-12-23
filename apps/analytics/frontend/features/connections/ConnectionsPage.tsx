import { Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, PageHeader, QueryError, Skeleton } from '@stratif-io/design-system'
import { NoConnectionScreen } from '@/components/ui/no-connection-screen'
import { ConnectionRow } from './components/ConnectionRow'
import { useConnections } from './hooks/useConnectionsData'

/** The warehouses that can be asked. */
export function ConnectionsPage() {
  const navigate = useNavigate()
  const { data: connections, error, refetch } = useConnections()

  if (error)
    return (
      <QueryError
        title="Your connections did not load"
        error={error}
        onRetry={() => void refetch()}
      />
    )
  if (connections?.length === 0) return <NoConnectionScreen />
  return (
    <div className="max-w-[860px]">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <PageHeader title="Connections" subtitle="The warehouses that hold your events." />
        <Button onClick={() => navigate('/connections/new')}>
          <Plus className="size-4" aria-hidden="true" />
          Add connection
        </Button>
      </div>
      {connections ? (
        <ul className="mt-6 border-t">
          {connections.map((connection) => (
            <ConnectionRow key={connection.id} connection={connection} />
          ))}
        </ul>
      ) : (
        <Skeleton className="mt-6 h-[72px]" />
      )}
    </div>
  )
}
