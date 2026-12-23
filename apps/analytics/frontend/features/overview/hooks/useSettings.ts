import { useSchemaConfig } from '@/features/connections/hooks/useConnectionsData'
import { useScope } from '@/features/question/hooks/useScope'

/** The settings of the connection. A new one has none, and each measure knows what is usual. */
export function useSettings() {
  const { connection } = useScope()
  return useSchemaConfig(connection ?? '').data ?? {}
}
