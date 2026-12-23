import { Suspense, useEffect } from 'react'
import { useLocation, Outlet } from 'react-router-dom'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { useAnalytics } from '@/lib/analytics'

function PageTracker() {
  const { page } = useAnalytics()
  const location = useLocation()
  useEffect(() => {
    page(location.pathname)
  }, [location.pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** Around every route, in the app and in the demo. */
export function RootLayout() {
  return (
    <ErrorBoundary>
      <Suspense fallback={null}>
        <PageTracker />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-background focus:text-foreground focus:rounded-md"
        >
          Skip to content
        </a>
        <Outlet />
      </Suspense>
    </ErrorBoundary>
  )
}
