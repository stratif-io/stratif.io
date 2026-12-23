import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SidebarButton,
} from '@stratif-io/design-system'
import { Database } from 'lucide-react'
import { engineName } from '@/features/connections/engines'
import { useConnections } from '@/features/connections/hooks/useConnectionsData'
import { useAppStore } from '@/stores'

const SLOW = 400 // ms. Before that, nobody has started to wait

/** How many queries are on their way, once it has lasted a little. */
function useWaiting() {
  const count = useAppStore(({ runningQueries, queuedQueries }) => runningQueries + queuedQueries)
  const [isSlow, setSlow] = useState(false)
  const isBusy = count > 0
  useEffect(() => {
    if (!isBusy) return setSlow(false)
    const timer = setTimeout(() => setSlow(true), SLOW)
    return () => clearTimeout(timer)
  }, [isBusy])
  return isSlow ? count : 0
}

interface ConnectionMenuProps {
  collapsed: boolean
  /** The demo has nothing to configure. */
  canManage: boolean
  onLeave?: () => void
}

/** Which warehouse answers, what it is doing, and the others. */
export function ConnectionMenu({ collapsed, canManage, onLeave }: ConnectionMenuProps) {
  const navigate = useNavigate()
  const { data: connections = [] } = useConnections()
  const active = useAppStore((state) => state.activeConnectionId)
  const setActive = useAppStore((state) => state.setActiveConnectionId)
  const connection = connections.find(({ id }) => id === active)
  const waiting = useWaiting()
  const engine = connection && engineName(connection.db_type)

  const goTo = (path: string) => {
    navigate(path)
    onLeave?.()
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarButton
          icon={<Database size={16} />}
          label={connection?.name ?? 'No connection'}
          note={waiting ? `${waiting} ${waiting === 1 ? 'query' : 'queries'} running` : engine}
          collapsed={collapsed}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="min-w-[226px] max-w-[340px]">
        {connections.length > 0 && (
          <>
            <DropdownMenuRadioGroup value={active ?? undefined} onValueChange={setActive}>
              {connections.map(({ id, name, db_type }) => (
                <DropdownMenuRadioItem key={id} value={id}>
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <span className="pl-3 text-xs font-normal text-faint">{engineName(db_type)}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        {canManage && (
          <DropdownMenuItem onSelect={() => goTo('/connections')}>
            Manage connections
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => goTo('/query-log')}>Query log</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
