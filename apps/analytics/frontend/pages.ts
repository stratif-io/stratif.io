import { lazy, type ComponentType } from 'react'

function page(path: string, load: () => Promise<ComponentType>) {
  return { path, load, Component: lazy(async () => ({ default: await load() })) }
}

/**
 * Every page of the app, each in its own file, loaded when it is opened. The
 * demo uses this list too: a page added here appears in both.
 */
export const pages = [
  page('/dashboard', () =>
    import('@/features/dashboard/DashboardPage').then((m) => m.DashboardPage)
  ),
  page('/trends', () => import('@/features/analytics/trends/TrendsPage').then((m) => m.TrendsPage)),
  page('/retention', () =>
    import('@/features/analytics/retention/RetentionPage').then((m) => m.RetentionPage)
  ),
  page('/paths', () =>
    import('@/features/analytics/paths/PathsExplorerPage').then((m) => m.PathsExplorerPage)
  ),
  page('/people', () => import('@/features/people/PeoplePage').then((m) => m.PeoplePage)),
  page('/funnel', () =>
    import('@/features/analytics/paths/FunnelDetailPage').then((m) => m.FunnelDetailPage)
  ),
  page('/pivot', () =>
    import('@/features/analytics/pivot/NewPivotPage').then((m) => m.NewPivotPage)
  ),
  page('/events', () => import('@/features/events/EventsPage').then((m) => m.EventsPage)),
  page('/connections', () =>
    import('@/features/connections/ConnectionsPage').then((m) => m.ConnectionsPage)
  ),
  page('/connections/new', () =>
    import('@/features/connections/NewConnectionPage').then((m) => m.NewConnectionPage)
  ),
  page('/connections/:id/:tab?', () =>
    import('@/features/connections/ConnectionDetailPage').then((m) => m.ConnectionDetailPage)
  ),
  page('/query-studio', () =>
    import('@/features/query-studio/QueryStudioPage').then((m) => m.QueryStudioPage)
  ),
  page('/query-log', () => import('@/features/query-log/QueryLogPage').then((m) => m.QueryLogPage)),
]

/** Any other address, without the sidebar. The demo opens its dashboard instead. */
export const NotFoundPage = lazy(() =>
  import('@/features/not-found/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
)
