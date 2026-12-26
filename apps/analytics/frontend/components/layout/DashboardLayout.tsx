import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Drawer, QueryError, TooltipProvider } from '@stratif-io/design-system'
import { Menu } from 'lucide-react'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { NoConnectionScreen } from '@/components/ui/no-connection-screen'
import { useAnalyses } from '@/features/analyses/hooks/useAnalyses'
import { analysisPath } from '@/features/analyses/path'
import { useSchemaConfig } from '@/features/connections/hooks/useConnectionsData'
import { useActiveConnection, useUrlSync } from '@/hooks'
import { getSemaphore } from '@/lib/api/semaphore'
import { pageAt, pages } from '@/pages'
import { useAppStore } from '@/stores'
import { PageSkeleton } from './PageSkeleton'
import { Sidebar, type SidebarProps } from './Sidebar'

/** The pages where connections are made: they need none. */
const isSetup = (pathname: string) => pathname.startsWith('/connections')

/** Asks a warehouse no more than it was set to answer at once. */
function useQueryLimit() {
  const active = useAppStore((state) => state.activeConnectionId)
  const { data: schema } = useSchemaConfig(active ?? '')
  const limit = schema?.max_concurrent_queries ?? 5
  useEffect(() => getSemaphore().setMax(limit), [limit])
}

/** The analyses share one page, and each has its own name. */
function usePageName(pathname: string) {
  const { data: analyses } = useAnalyses()
  const analysis = analyses?.find(({ id }) => pathname === analysisPath(id))
  return analysis?.name ?? pageAt(pathname)?.name
}

/** Goes inside the Suspense, whose effects wait for the first page. */
function OtherPages() {
  useEffect(() => {
    pages.forEach((page) => page.load())
  }, [])
  return null
}

/**
 * The frame around every page. The demo reuses it: its props are what the demo
 * adds to stratif.io, or leaves out.
 */
export function DashboardLayout(sidebar: SidebarProps) {
  const { pathname, key } = useLocation()
  const isSettled = useUrlSync()
  const connections = useActiveConnection()
  useQueryLimit()

  const [isMenuOpen, setMenuOpen] = useState(false)
  const name = usePageName(pathname)
  useEffect(() => {
    document.title = name ? `${name} — stratif.io` : 'stratif.io'
  }, [name])

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh bg-background max-desk:flex-col">
        <Sidebar {...sidebar} />
        <header className="flex h-12 shrink-0 items-center gap-1 px-1 desk:hidden">
          <button
            type="button"
            aria-label="Menu"
            onClick={() => setMenuOpen(true)}
            className="grid size-11 place-items-center rounded-md"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <b className="text-[15px] font-[640]">{name}</b>
        </header>
        <Drawer open={isMenuOpen} onOpenChange={setMenuOpen} title="Menu">
          <Sidebar {...sidebar} onLeave={() => setMenuOpen(false)} />
        </Drawer>
        <main
          id="main-content"
          tabIndex={-1}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-7 pl-7 pr-10 pt-6 outline-none max-[1180px]:pr-7 max-desk:px-4 max-desk:pb-8 max-desk:pt-1.5"
        >
          <ErrorBoundary at={key}>
            <Suspense fallback={<PageSkeleton />}>
              {connections.isLoadingError && !isSetup(pathname) ? (
                <QueryError
                  title="Your connections did not load"
                  error={connections.error}
                  onRetry={() => void connections.refetch()}
                />
              ) : connections.data?.length === 0 && !isSetup(pathname) ? (
                <NoConnectionScreen />
              ) : (
                isSettled && (
                  <>
                    <Outlet />
                    <OtherPages />
                  </>
                )
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </TooltipProvider>
  )
}
