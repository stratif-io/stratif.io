import { useNavigate } from 'react-router-dom'
import { NoConnectionScreen as Screen } from '@stratif-io/design-system'

export function NoConnectionScreen() {
  const navigate = useNavigate()
  return <Screen onAddConnection={() => navigate('/connections/new')} />
}
