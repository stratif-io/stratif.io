import { createContext, useMemo, type ReactNode } from 'react'
import type { AnalyticsAdapter } from './types'

const noop: AnalyticsAdapter = {
  track: () => {},
  page: () => {},
}

// eslint-disable-next-line react-refresh/only-export-components
export const AnalyticsContext = createContext<AnalyticsAdapter>(noop)

interface AnalyticsProviderProps {
  adapter?: AnalyticsAdapter
  children: ReactNode
}

export function AnalyticsProvider({ adapter = noop, children }: AnalyticsProviderProps) {
  // Umami answers a promise. Given back by an effect, React takes it for its clean-up.
  const silent = useMemo<AnalyticsAdapter>(
    () => ({
      track: (...event) => void adapter.track(...event),
      page: (...path) => void adapter.page(...path),
    }),
    [adapter]
  )
  return <AnalyticsContext.Provider value={silent}>{children}</AnalyticsContext.Provider>
}
