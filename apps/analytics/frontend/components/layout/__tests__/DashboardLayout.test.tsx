import { lazy, type ComponentType } from 'react'
import { act, screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pages } from '@/pages'
import { useAppStore } from '@/stores'
import { openAt, type Answer } from '@/test/app'
import { DashboardLayout } from '../DashboardLayout'
import type { SidebarProps } from '../Sidebar'

const download = vi.hoisted(() => vi.fn())
vi.mock('@/pages', async (original) => {
  const { pages, pageAt } = await original<typeof import('@/pages')>()
  return { pageAt, pages: pages.map((page) => ({ ...page, load: download })) }
})

const AUTUMN = 'from=2026-09-14&to=2026-12-13&per=week'
const open = (
  address = `/trends?${AUTUMN}`,
  answers?: Record<string, Answer>,
  sidebar: SidebarProps = {},
  Trends: ComponentType = () => <p>The page</p>
) =>
  openAt(
    address,
    <Routes>
      <Route element={<DashboardLayout {...sidebar} />}>
        <Route path="/trends" element={<Trends />} />
        <Route path="*" element={<p>The page</p>} />
      </Route>
    </Routes>,
    answers
  )
const link = (name: string) => screen.getByRole('link', { name })
const button = (name: string | RegExp) => screen.findByRole('button', { name })

afterEach(() => {
  vi.useRealTimers()
  download.mockClear()
})

describe('the menu', () => {
  it('has one name per page and per analysis, and shows which one is open', async () => {
    open()
    await screen.findByRole('link', { name: 'Habits' })
    const pages = within(screen.getByRole('navigation')).getAllByRole('link')
    expect(pages.map(({ textContent }) => textContent)).toEqual([
      'Overview',
      'Trends',
      'Funnel',
      'Retention',
      'Paths',
      'Habits',
      'Lifecycle',
      'Sources',
      'People',
      'Events',
      'SQL',
    ])
    expect(link('Trends')).toHaveAttribute('aria-current', 'page')
  })

  it('names the page in the tab of the browser', () => {
    open('/paths')
    expect(document.title).toBe('Paths — stratif.io')
  })

  it('opens the page of an analysis, with its name', async () => {
    const { user, path, words } = open()
    await user.click(await screen.findByRole('link', { name: 'Habits' }))
    expect([path(), words().from]).toEqual(['/analysis/habits', '2026-09-14'])
    expect(document.title).toBe('Habits — stratif.io')
    expect(link('Habits')).toHaveAttribute('aria-current', 'page')
  })

  it('takes the period and the conditions to the next page', async () => {
    const { user, path, words } = open(`/trends?${AUTUMN}&f_country=FR&measure=unique_users`)
    await user.click(link('Funnel'))
    expect([path(), words()]).toEqual([
      '/funnel',
      { conn: 'one', from: '2026-09-14', to: '2026-12-13', per: 'week', f_country: 'FR' },
    ])
  })

  it('finds a page the way it was left', async () => {
    const { user, words } = open(`/trends?${AUTUMN}&measure=unique_users`)
    await user.click(link('Funnel'))
    await user.click(link('Trends'))
    expect(words().measure).toBe('unique_users')
  })
})

it('gets the code of every page, once the first one is there', async () => {
  open()
  await screen.findByText('The page')
  expect(download).toHaveBeenCalledTimes(pages.length)
})

describe('a page in trouble', () => {
  it('leaves the menu there while it is on its way, and arrives before the others', () => {
    const Slow = lazy(() => new Promise<never>(() => {}))
    open(undefined, undefined, {}, Slow)
    expect(link('Trends')).toBeInTheDocument()
    expect(download).not.toHaveBeenCalled()
  })

  it('leaves the others open when it stops working', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { user } = open(undefined, undefined, {}, () => {
      throw new Error('No rows')
    })
    expect(await screen.findByText('This page stopped working')).toBeInTheDocument()
    await user.click(link('Funnel'))
    expect(await screen.findByText('The page')).toBeInTheDocument()
  })
})

describe('the foot of the menu', () => {
  it('says which warehouse answers, and asks another one', async () => {
    const { user, words } = open()
    const warehouse = await button(/Warehouse/)
    expect(warehouse).toHaveTextContent('WarehouseDuckDB')
    await user.click(warehouse)
    await user.click(screen.getByRole('menuitemradio', { name: /Old one/ }))
    await waitFor(() => expect(words().conn).toBe('two'))
  })

  it('counts the queries that take their time', async () => {
    open()
    await button(/Warehouse/)
    act(() => useAppStore.getState().setQueryCounts(2, 1))
    expect(await screen.findByText('3 queries running')).toBeInTheDocument()
  })

  it('leads to the connections and to the log', async () => {
    const { user, path } = open()
    await user.click(await button(/Warehouse/))
    expect(screen.getByRole('menuitem', { name: 'Query log' })).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'Manage connections' }))
    expect(path()).toBe('/connections')
  })

  it('has nothing to configure in the demo, and its links', async () => {
    const onClick = vi.fn()
    const docs = { key: 'docs', label: 'Docs', icon: null, onClick }
    const { user } = open(undefined, undefined, {
      hidden: ['/connections'],
      footerSections: [{ label: '', items: [docs] }],
    })
    await user.click(await button('Docs'))
    expect(onClick).toHaveBeenCalledOnce()
    await user.click(await button(/Warehouse/))
    expect(screen.queryByRole('menuitem', { name: 'Manage connections' })).toBeNull()
  })

  it('changes the theme', async () => {
    const { user } = open()
    await user.click(await button('System theme'))
    await user.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    expect(document.documentElement).toHaveClass('dark')
  })
})

describe('the connection', () => {
  it('is asked for when there is none', async () => {
    const { user, path } = open(undefined, { '/api/connections': [] })
    expect(await screen.findByText('Where are your events?')).toBeInTheDocument()
    expect(screen.queryByText('The page')).not.toBeInTheDocument()
    await user.click(await button('Connect a database'))
    expect(path()).toBe('/connections/new')
    expect(screen.getByText('The page')).toBeInTheDocument()
  })

  it('is asked for again when the list did not load', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('Out of memory'))
    const { user } = open(undefined, { '/api/connections': list })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your connections did not loadOut of memory'
    )
    list.mockResolvedValue([{ id: 'one', name: 'Warehouse', db_type: 'duckdb' }])
    await user.click(await button('Try again'))
    expect(await screen.findByText('The page')).toBeInTheDocument()
  })

  it('is the first one when the last one is gone', async () => {
    open(undefined, { '/api/connections': [{ id: 'three', name: 'New', db_type: 'sqlite' }] })
    await waitFor(() => expect(useAppStore.getState().activeConnectionId).toBe('three'))
    expect(screen.getByText('The page')).toBeInTheDocument()
  })
})

describe('the menu of a phone', () => {
  const openMenu = async () => {
    const app = open()
    await app.user.click(await button('Menu'))
    return { ...app, menu: within(screen.getByRole('dialog', { name: 'Menu' })) }
  }
  const isGone = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

  it('is over the page until another one is chosen', async () => {
    const { user, path, menu } = await openMenu()
    await user.click(menu.getByRole('link', { name: 'People' }))
    expect(path()).toBe('/people')
    await isGone()
  })

  it('goes away with what its foot leads to', async () => {
    const { user, path, menu } = await openMenu()
    await user.click(await menu.findByRole('button', { name: /Warehouse/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Query log' }))
    expect(path()).toBe('/query-log')
    await isGone()
  })
})
