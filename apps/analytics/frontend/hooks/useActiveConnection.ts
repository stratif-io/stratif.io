import { useEffect } from 'react'
import { useConnections } from '@/features/connections/hooks/useConnectionsData'
import { useAppStore } from '@/stores'

/** The connections. The first one is active until another is chosen, or when that one is gone. */
export function useActiveConnection() {
  const query = useConnections()
  const connections = query.data
  const active = useAppStore((state) => state.activeConnectionId)
  const setActive = useAppStore((state) => state.setActiveConnectionId)

  useEffect(() => {
    if (!connections || connections.some(({ id }) => id === active)) return
    const first = connections[0]?.id ?? null
    if (first !== active) setActive(first)
  }, [connections, active, setActive])

  return query
}
