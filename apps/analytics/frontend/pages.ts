import { lazy, type ComponentType } from 'react'
import { matchPath } from 'react-router-dom'

function page(path: string, name: string, load: () => Promise<ComponentType>) {
  return { path, name, load, Component: lazy(async () => ({ default: await load() })) }
}

/**
 * Every page of the app, each in its own file, loaded when it is opened. The
 * demo uses this list too: a page added here appears in both.
 */
export const pages = [
  page('/dashboard', 'Overview', () =>
    import('@/features/overview/OverviewPage').then((m) => m.OverviewPage)
  ),
  page('/thread', 'Thread', () => import('@/features/thread/ThreadPage').then((m) => m.ThreadPage)),
  page('/trends', 'Trends', () =>
    import('@/features/analytics/trends/TrendsPage').then((m) => m.TrendsPage)
  ),
  page('/funnel', 'Funnel', () =>
    import('@/features/analytics/funnel/FunnelPage').then((m) => m.FunnelPage)
  ),
  page('/retention', 'Cohorts', () =>
    import('@/features/analytics/retention/RetentionPage').then((m) => m.RetentionPage)
  ),
  page('/loyalty', 'Loyalty', () =>
    import('@/features/analytics/loyalty/LoyaltyPage').then((m) => m.LoyaltyPage)
  ),
  page('/paths', 'Paths', () =>
    import('@/features/analytics/paths/PathsPage').then((m) => m.PathsPage)
  ),
  page('/analysis/:id', 'Analysis', () =>
    import('@/features/analyses/AnalysisPage').then((m) => m.AnalysisPage)
  ),
  page('/people', 'People', () => import('@/features/people/PeoplePage').then((m) => m.PeoplePage)),
  page('/events', 'Events', () => import('@/features/events/EventsPage').then((m) => m.EventsPage)),
  page('/query-studio', 'SQL', () =>
    import('@/features/query-studio/QueryStudioPage').then((m) => m.QueryStudioPage)
  ),
  page('/pivot', 'Pivot', () =>
    import('@/features/analytics/pivot/PivotPage').then((m) => m.PivotPage)
  ),
  page('/reference/*', 'API', () =>
    import('@/features/reference/ReferencePage').then((m) => m.ReferencePage)
  ),
  page('/connections', 'Connections', () =>
    import('@/features/connections/ConnectionsPage').then((m) => m.ConnectionsPage)
  ),
  page('/connections/new', 'New connection', () =>
    import('@/features/connections/NewConnectionPage').then((m) => m.NewConnectionPage)
  ),
  page('/connections/:id/:tab?', 'Setup', () =>
    import('@/features/connections/ConnectionDetailPage').then((m) => m.ConnectionDetailPage)
  ),
  page('/query-log', 'Query log', () =>
    import('@/features/query-log/QueryLogPage').then((m) => m.QueryLogPage)
  ),
]

export const pageAt = (pathname: string) => pages.find(({ path }) => matchPath(path, pathname))

/** Any other address, without the sidebar. The demo opens its dashboard instead. */
export const NotFoundPage = lazy(() =>
  import('@/features/not-found/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
)
