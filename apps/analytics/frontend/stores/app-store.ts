import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { DateRange, Granularity } from '@/types'
import { initSemaphore, type TaskEnd } from '@/lib/api/semaphore'
import type { Filters } from '@/lib/conditions'
import { PRESETS, presetOf } from '@/lib/period'
import type { Scope } from '@/lib/scope'

export type QueryHistoryEntry = {
  id: string
  cardName: string
  querySnippet: string
  /** Actual SQL returned by the API, attached after the response resolves. */
  sql?: string | string[]
  startedAt: number
  finishedAt?: number
  status: 'running' | TaskEnd
  /** Lookup/dimension-value queries (filter dropdowns, distinct values). Hidden by default. */
  auxiliary?: boolean
  /** What the server was asked, for a program that asks the same. */
  address?: string
}

const QUERY_LOG_CAP = 200
const DEFAULT_PRESET = '7d'
const daysOf = (presetId: string | null) =>
  PRESETS.find((p) => p.id === presetId)?.range(new Date())

interface AppState {
  theme: 'light' | 'dark' | 'system'
  setTheme: (theme: 'light' | 'dark' | 'system') => void

  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void

  activeConnectionId: string | null
  /** Its events and its properties are others: the last question goes. */
  setActiveConnectionId: (id: string | null) => void

  /**
   * The last question. The address of a page is what it answers (see `useScope`); this is where
   * the next page starts from.
   */
  dateRange: DateRange
  /** "7d" when these days are the last seven: they move with the calendar. */
  presetId: string | null
  granularity: Granularity
  activeFilters: Filters
  /** Everybody, or the ones at the end of a thread. */
  people: Scope['people']
  /** The rest of the address of each page, until the app is closed. */
  pageWords: Record<string, string>
  remember: (scope: Omit<Scope, 'connection'>, path?: string, words?: string) => void

  runningQueries: number
  queuedQueries: number
  setQueryCounts: (running: number, queued: number) => void

  /** SQL to pre-populate Query Studio with — ephemeral, cleared after consumption. */
  pendingQueryStudioSql: string | null
  setPendingQueryStudioSql: (sql: string | null) => void

  /** Every query since the app was opened, the last one first. */
  queryLog: QueryHistoryEntry[]
  addQueryStart: (entry: Omit<QueryHistoryEntry, 'startedAt' | 'status'>) => void
  markQueryFinish: (id: string, status: TaskEnd) => void
  setQuerySql: (id: string, sql: string | string[]) => void
  clearQueryLog: () => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),

      sidebarOpen: window.innerWidth >= 1024,
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),

      activeConnectionId: null,
      setActiveConnectionId: (activeConnectionId) =>
        set({ activeConnectionId, activeFilters: {}, people: null, pageWords: {} }),

      dateRange: daysOf(DEFAULT_PRESET)!,
      presetId: DEFAULT_PRESET,
      granularity: 'day',
      activeFilters: {},
      people: null,
      pageWords: {},
      remember: ({ range, unit, filters, people }, path, words = '') => {
        const now = get()
        const next = {
          dateRange: range,
          granularity: unit,
          activeFilters: filters,
          people,
          pageWords: path ? { ...now.pageWords, [path]: words } : now.pageWords,
        }
        const { dateRange, granularity, activeFilters, pageWords } = now
        const same = JSON.stringify([dateRange, granularity, activeFilters, now.people, pageWords])
        if (JSON.stringify(Object.values(next)) === same) return
        set({ ...next, presetId: presetOf(range, new Date())?.id ?? null })
      },

      runningQueries: 0,
      queuedQueries: 0,
      setQueryCounts: (running, queued) => set({ runningQueries: running, queuedQueries: queued }),

      pendingQueryStudioSql: null,
      setPendingQueryStudioSql: (sql) => set({ pendingQueryStudioSql: sql }),

      queryLog: [],
      addQueryStart: (entry) =>
        set((state) => ({
          queryLog: [
            { ...entry, startedAt: Date.now(), status: 'running' as const },
            ...state.queryLog,
          ].slice(0, QUERY_LOG_CAP),
        })),
      markQueryFinish: (id, status) =>
        set((state) => ({
          queryLog: state.queryLog.map((e) =>
            e.id === id ? { ...e, status, finishedAt: Date.now() } : e
          ),
        })),
      setQuerySql: (id, sql) =>
        set((state) => ({
          queryLog: state.queryLog.map((e) => (e.id === id ? { ...e, sql } : e)),
        })),
      clearQueryLog: () => set({ queryLog: [] }),
    }),
    {
      name: 'stratifio-storage',
      partialize: (state) => ({
        theme: state.theme,
        granularity: state.granularity,
        dateRange: state.dateRange,
        presetId: state.presetId,
        sidebarOpen: state.sidebarOpen,
        activeConnectionId: state.activeConnectionId,
        activeFilters: state.activeFilters,
        people: state.people,
      }),
      // JSON has no dates. And "the last seven days" are not the ones of the last visit.
      merge: (kept, state) => {
        const saved = kept as Partial<AppState> | undefined
        const { from, to } = saved?.dateRange ?? state.dateRange
        return {
          ...state,
          ...saved,
          dateRange: daysOf(saved?.presetId ?? null) ?? {
            from: from && new Date(from),
            to: to && new Date(to),
          },
        }
      },
    }
  )
)

// Initialize the global query semaphore, wired to the Zustand store.
// Must run after store creation to avoid circular dependency.
initSemaphore({
  onCountChange: (running, queued) => useAppStore.getState().setQueryCounts(running, queued),
  onTaskStart: (id, meta) => useAppStore.getState().addQueryStart({ id, ...meta }),
  onTaskFinish: (id, status) => useAppStore.getState().markQueryFinish(id, status),
})
