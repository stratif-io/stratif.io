import { lazy, type ComponentType } from 'react'

function page(path: string, load: () => Promise<ComponentType>) {
  return { path, Component: lazy(async () => ({ default: await load() })) }
}

/**
 * Every page of the app, loaded when it is opened. The hosted version and the
 * public demo use this list too: a page added here appears in all of them.
 */
export const pages = [
  page('/dashboard', () => import('@/features/dashboard').then((m) => m.DashboardPage)),
  page('/trends', () => import('@/features/analytics').then((m) => m.TrendsPage)),
  page('/retention', () => import('@/features/analytics').then((m) => m.RetentionPage)),
  page('/paths', () => import('@/features/analytics').then((m) => m.PathsExplorerPage)),
  page('/people', () => import('@/features/people').then((m) => m.PeoplePage)),
  page('/funnel', () => import('@/features/analytics').then((m) => m.FunnelDetailPage)),
  page('/pivot', () => import('@/features/analytics').then((m) => m.NewPivotPage)),
  page('/events', () => import('@/features/events').then((m) => m.EventsPage)),
  page('/connections', () => import('@/features/connections').then((m) => m.ConnectionsPage)),
  page('/connections/new', () => import('@/features/connections').then((m) => m.NewConnectionPage)),
  page('/connections/:id/:tab?', () =>
    import('@/features/connections').then((m) => m.ConnectionDetailPage)
  ),
  page('/query-studio', () =>
    import('@/features/query-studio/QueryStudioPage').then((m) => m.QueryStudioPage)
  ),
  page('/query-log', () => import('@/features/query-log/QueryLogPage').then((m) => m.QueryLogPage)),
]
