import { useNavigate } from 'react-router-dom'
import { NoConnectionGuard as Guard, NoConnectionScreen as Screen } from '@stratif-io/design-system'
import { useAppStore } from '@/stores'

function useAddConnection() {
  const navigate = useNavigate()
  return () => navigate('/connections/new')
}

export function NoConnectionScreen() {
  return <Screen onAddConnection={useAddConnection()} />
}

/** Shows its children once a connection is active, or how to add one. */
export function NoConnectionGuard({ children }: { children: React.ReactNode }) {
  const { activeConnectionId } = useAppStore()
  return (
    <Guard hasConnection={Boolean(activeConnectionId)} onAddConnection={useAddConnection()}>
      {children}
    </Guard>
  )
}
