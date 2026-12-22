import { StrictMode, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/lib/api'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { ToastProvider } from '@/components/ui/toast-provider'
import { AnalyticsProvider, loggingAdapter } from '@/lib/analytics'
import { reloadOnNewVersion } from '@/lib/new-version'
import { DashboardLayout } from '@/components/layout'
import { pages } from '@/pages'
import { RootLayout } from './App'
import './index.css'

const adapter = import.meta.env.VITE_ANALYTICS_DEBUG === 'true' ? loggingAdapter : undefined

const NotFoundPage = lazy(() =>
  import('@/features/not-found/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
)

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        element: <DashboardLayout />,
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          ...pages,
          { path: '/settings', element: <Navigate to="/connections" replace /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

reloadOnNewVersion()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <AnalyticsProvider adapter={adapter}>
          <RouterProvider router={router} />
          <ToastProvider />
        </AnalyticsProvider>
      </ErrorBoundary>
    </QueryClientProvider>
  </StrictMode>
)
