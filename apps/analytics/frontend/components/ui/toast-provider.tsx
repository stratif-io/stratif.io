import { ToastProvider as Provider } from '@stratif-io/design-system'
import { useAppStore } from '@/stores/app-store'

export function ToastProvider() {
  return <Provider theme={useAppStore((state) => state.theme)} />
}
