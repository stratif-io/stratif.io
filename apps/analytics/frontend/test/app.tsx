import { TooltipProvider } from '@stratif-io/design-system'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { vi } from 'vitest'
import { useUrlSync } from '@/hooks'
import { useAppStore } from '@/stores'
import type { Analysis } from '@/types'

type Given = object | null | Promise<object>
export type Answer = object | ((asked: URLSearchParams, sent?: unknown) => Given)

/** The day it is in every test that uses this file. */
export const NOW = new Date('2026-12-23T10:02')

const PROPERTIES = [
  { value: 'event_name', label: 'Event Name' },
  { value: 'user_id', label: 'User ID' },
  { value: 'week', label: 'Week' },
  { value: 'country', label: 'Country' },
  { value: 'device_type', label: 'Device Type' },
  { value: 'plan', label: 'Plan' },
]
const EVENTS = [
  { event_name: 'Completed task', count_events: 1000, unique_users: 90 },
  { event_name: 'Opened project', count_events: 800, unique_users: 95 },
  { event_name: 'Created project', count_events: 120, unique_users: 80 },
  { event_name: 'Signed up', count_events: 100, unique_users: 100 },
  { event_name: 'Upgraded plan', count_events: 20, unique_users: 20 },
]

/** Five of the analyses that the server knows, one of each figure. */
export const ANALYSES: Analysis[] = [
  {
    id: 'habits',
    section: 'Retention',
    name: 'Habits',
    icon: 'M3 3h18',
    question: 'During how many {unit}s did people do {event}',
    words: { unit: { kind: 'unit' }, event: { kind: 'event', any: 'anything', step: 'last' } },
    figure: 'columns',
    counts: 'people',
    people: { People: 'did {event} during {row} different {unit}s' },
  },
  {
    id: 'lifecycle',
    section: 'Retention',
    name: 'Lifecycle',
    icon: 'M3 3h18',
    question: 'Each {unit}, how many people are new or leave',
    words: { unit: { kind: 'unit' } },
    figure: 'layers',
    counts: 'people',
    people: { New: 'came for the first time {row}', Gone: 'did not come {row}' },
  },
  {
    id: 'sources',
    section: 'Audience',
    name: 'Sources',
    icon: 'M3 3h18',
    question: 'Where do new people come from, by {by}, and how many then do {event}',
    words: {
      by: { kind: 'property', categories: ['marketing', 'geography', 'device'] },
      event: { kind: 'event', any: null, step: 'last' },
    },
    figure: 'ranks',
    counts: 'people',
    people: { 'New people': 'first came {row}', 'Then did it': 'first came {row} and did {event}' },
  },
  {
    id: 'engagement',
    section: 'Audience',
    name: 'Engagement',
    icon: 'M3 3h18',
    question: 'Do people do more than one thing, and come back, by {by}',
    words: { by: { kind: 'property', categories: ['marketing', 'geography', 'device'] } },
    figure: 'beads',
    counts: 'people',
    people: {
      People: 'first came {row}',
      'Did a single thing': 'first came {row} and did a single thing',
    },
  },
  {
    id: 'hours',
    section: 'Behavior',
    name: 'Hours',
    icon: 'M3 3h18',
    question: 'At what time do people do {event} on {day}s,',
    words: {
      event: { kind: 'event', any: 'anything', step: 'last' },
      day: { kind: 'choice', options: ['Monday'], any: 'any day' },
    },
    figure: 'clock',
    counts: 'people',
    people: { 'All week': 'did {event} at {row}', Monday: 'did {event} on a Monday at {row}' },
  },
]

/** A small warehouse, with two years of events. */
const WAREHOUSE: Record<string, Answer> = {
  '/api/connections': [
    { id: 'one', name: 'Warehouse', db_type: 'duckdb' },
    { id: 'two', name: 'Old one', db_type: 'postgresql' },
  ],
  '/api/connections/one/schema': { custom_properties: [], max_concurrent_queries: 5 },
  '/api/connections/one/filters': {
    filter_fields: [
      { ref: '', field: 'country', label: 'Country', icon: '' },
      { ref: '', field: 'device_type', label: 'Device', icon: '' },
    ],
  },
  '/api/analyses': ANALYSES,
  '/api/pivot/options': { dimensions: PROPERTIES, measures: [], numeric_dimensions: [] },
  '/api/pivot?event_name': { data: EVENTS },
  '/api/pivot?date': { data: [{ date: '2024-12-25', count_events: 10 }] },
  '/api/path-funnel/first-steps': {
    steps: ['Signed up', 'Opened project', 'Created project', 'Upgraded plan'],
  },
}

/**
 * Opens a page at an address, in front of a server that gives these answers. `/api/pivot?week` is
 * the answer to a pivot by week.
 */
export function openPage(page: ReactNode, address: string, answers?: Record<string, Answer>) {
  return openAt(address, <Settled>{page}</Settled>, answers)
}

/** The flags and the logos that are somewhere: ["fr", "chrome"]. */
export const iconsIn = (element: Element) =>
  [...element.querySelectorAll('img')].map(({ src }) => /(\w+)\.svg/.exec(src)?.[1])

/** What the layout does for the pages. */
function Settled({ children }: { children: ReactNode }) {
  useUrlSync()
  return children
}

/** The same, for something that takes care of its address. */
export function openAt(address: string, page: ReactNode, answers: Record<string, Answer> = {}) {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  useAppStore.setState({ ...useAppStore.getInitialState(), activeConnectionId: 'one' }, true)

  const known = { ...WAREHOUSE, ...answers }
  const questions: { path: string; asked: URLSearchParams; sent?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const { pathname, searchParams: asked } = new URL(url, 'http://localhost')
      const path = pathname.replace(/\/$/, '')
      const pivot = `${path}?${asked.get('row_dimensions')}`
      const answer = known[pivot] ?? known[path]
      const sent = init?.body && JSON.parse(String(init.body))
      questions.push({ path, asked, sent })
      if (!answer) return Response.json({ detail: `No answer for ${url}` }, { status: 500 })
      const stopped = new Promise<never>((_, stop) => {
        init?.signal?.addEventListener('abort', () => stop(init.signal!.reason))
      })
      const given = typeof answer === 'function' ? answer(asked, sent) : answer
      const said = await Promise.race([given, stopped])
      return said instanceof Response ? said : Response.json(said)
    })
  )

  let here = ''
  let go: ReturnType<typeof useNavigate>
  function Address() {
    const { pathname, search } = useLocation()
    here = pathname + search
    go = useNavigate()
    return null
  }
  const { unmount } = render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[address]}>
        <TooltipProvider>
          <Address />
          {page}
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>
  )
  return {
    user: userEvent.setup(),
    close: unmount,
    /** The words of the address. */
    words: () => Object.fromEntries(new URL(here, 'http://localhost').searchParams),
    path: () => here.split('?')[0],
    /** The button of the browser. */
    back: () => act(() => void go(-1)),
    /** What the server was asked, the last question first. */
    asked: (path: string) =>
      questions
        .filter((question) => question.path === path)
        .map((question) => Object.fromEntries(question.asked))
        .reverse(),
    /** What the server was given, the last one first. */
    sent: (path: string) =>
      questions
        .filter((question) => question.path === path && question.sent)
        .map((question) => question.sent)
        .reverse(),
  }
}
