import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openPage, type Answer } from '@/test/app'
import type { TableEntry } from '@/types'
import { CatalogBrowser } from '../CatalogBrowser'

const table = (name: string, table_schema = 'main', catalog: string | null = null): TableEntry => ({
  catalog,
  table_schema,
  name,
  full_name: [catalog, table_schema, name].filter(Boolean).join('.'),
})
const onTable = vi.fn()
const onColumn = vi.fn()
const open = (tables: TableEntry[], answers?: Record<string, Answer>) =>
  openPage(<CatalogBrowser onTable={onTable} onColumn={onColumn} />, '/query-studio', {
    '/api/connections/one/schema': { events_table: 'events', custom_properties: [] },
    '/api/connections/one/tables': { tables },
    '/api/connections/one/columns': (asked) => ({ columns: [`id of ${asked.get('table')}`] }),
    ...answers,
  })
const button = (name: string | RegExp) => screen.findByRole('button', { name })

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('CatalogBrowser', () => {
  it('shows the columns of the events at once, and the other tables', async () => {
    open([table('orders'), table('events')])
    expect(await button('id of main.events')).toBeVisible()
    expect(await button('orders')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'id of main.orders' })).not.toBeInTheDocument()
  })

  it('shows the tables of a connection that has no settings yet', async () => {
    open([table('orders')], { '/api/connections/one/schema': () => null as unknown as object })
    expect(await button('orders')).toBeVisible()
  })

  it('opens and closes a table, without writing its name', async () => {
    const { user } = open([table('orders'), table('events')])
    await user.click(await button('Columns of orders'))
    expect(await button('id of main.orders')).toBeVisible()
    await user.click(await button('Columns of orders'))
    expect(screen.queryByRole('button', { name: 'id of main.orders' })).not.toBeInTheDocument()
    expect(onTable).not.toHaveBeenCalled()
  })

  it('gives the full name of a table, and the name of a column', async () => {
    const { user } = open([table('events')])
    await user.click(await button('events'))
    await user.click(await button('id of main.events'))
    expect([onTable.mock.calls, onColumn.mock.calls]).toEqual([
      [['main.events']],
      [['id of main.events']],
    ])
  })

  it('writes the name of daily tables as BigQuery wants it', async () => {
    const { user } = open([table('events_*', 'analytics_42')])
    await user.click(await button('events_*'))
    expect(onTable).toHaveBeenCalledWith('`analytics_42.events_*`')
  })

  it('has a level for the schemas when there are several, open on the events', async () => {
    const { user } = open([table('events'), table('invoices', 'finance')])
    expect(await button('events')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'invoices' })).not.toBeInTheDocument()
    await user.click(await button('finance'))
    expect(await button('invoices')).toBeVisible()
  })

  it('has a level for the catalogs too', async () => {
    const { user } = open([
      table('events', 'web', 'prod'),
      table('invoices', 'finance', 'prod'),
      table('events_copy', 'web', 'dev'),
    ])
    await user.click(await button('dev'))
    await user.click(await button('events_copy'))
    expect(onTable).toHaveBeenCalledWith('dev.web.events_copy')
  })

  it('finds a table when there are many, wherever it is', async () => {
    const many = Array.from({ length: 12 }, (_, i) => table(`table ${i}`))
    const { user } = open([...many, table('invoices', 'finance')])
    const field = await screen.findByPlaceholderText('Search tables…')
    await user.type(field, 'INVO')
    expect(await button('invoices')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'table 1' })).not.toBeInTheDocument()
  })

  it('says it when the tables cannot be listed', async () => {
    openPage(<CatalogBrowser onTable={onTable} onColumn={onColumn} />, '/query-studio')
    expect(await screen.findByText('Your tables could not be listed.')).toBeVisible()
  })

  it('says it when the columns cannot be listed', async () => {
    openPage(<CatalogBrowser onTable={onTable} onColumn={onColumn} />, '/query-studio', {
      '/api/connections/one/schema': { events_table: 'events', custom_properties: [] },
      '/api/connections/one/tables': { tables: [table('events')] },
    })
    expect(await screen.findByText('Its columns could not be listed.')).toBeVisible()
  })
})
