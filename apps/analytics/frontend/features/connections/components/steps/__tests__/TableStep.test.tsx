import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { openPage, type Answer } from '@/test/app'
import { TableStep } from '../TableStep'

afterEach(() => vi.useRealTimers())

const item = (kind: string, full_name: string) => ({
  kind,
  full_name,
  name: full_name.split('.').at(-1),
})
const TABLES = ['public.events', 'public.users', 'analytics.page_views'].map((full_name) => ({
  full_name,
}))

function open(currentTable = '', answers?: Record<string, Answer>) {
  const onConfirm = vi.fn()
  const page = openPage(
    <TableStep connId="shop" currentTable={currentTable} onConfirm={onConfirm} />,
    '/connections',
    {
      '/api/connections/shop/tables': { tables: TABLES },
      '/api/connections/shop/browse': (asked) => ({
        items:
          asked.get('schema') === 'public'
            ? [item('table', 'public.events'), item('table', 'public.users')]
            : [item('schema', 'public'), item('schema', 'analytics')],
      }),
      ...answers,
    }
  )
  return { ...page, onConfirm }
}

const button = (name: string) => screen.findByRole('button', { name })
const confirm = () => screen.getByRole('button', { name: /confirm table/i })

it('goes through the schemas to a table', async () => {
  const { user, onConfirm } = open()
  await user.click(await button('public'))
  await user.click(await button('events'))
  expect(screen.getByTestId('selected-table-bar')).toHaveTextContent('public.events')
  expect(await button('events')).toHaveAttribute('aria-pressed', 'true')

  await user.click(confirm())
  expect(onConfirm).toHaveBeenCalledWith('public.events')
})

it('comes back from a schema', async () => {
  const { user } = open()
  await user.click(await button('public'))
  await button('events')
  await user.click(await button('All'))
  expect(await button('analytics')).toBeInTheDocument()
})

it('takes the keyboard into the schema that opens', async () => {
  const { user } = open()
  await user.click(await button('public'))
  expect(screen.getByText('public')).toHaveFocus()
  await button('events')
  await user.tab()
  expect(await button('events')).toHaveFocus()
})

it('finds a table by its name', async () => {
  const { user, onConfirm } = open()
  await user.type(await screen.findByPlaceholderText('Search tables…'), 'EVENT')
  expect(screen.queryByRole('button', { name: 'public.users' })).not.toBeInTheDocument()
  await user.click(await button('public.events'))
  await user.click(confirm())
  expect(onConfirm).toHaveBeenCalledWith('public.events')
})

it('forgets the search', async () => {
  const { user } = open()
  await user.type(await screen.findByPlaceholderText('Search tables…'), 'nothing')
  expect(screen.getByText('No tables found.')).toBeInTheDocument()
  await user.click(await button('Clear search'))
  expect(await button('public')).toBeInTheDocument()
})

it('starts from the table of today, and waits for one', async () => {
  const { user } = open('public.events')
  expect(await screen.findByTestId('selected-table-bar')).toHaveTextContent('public.events')
  expect(confirm()).toBeEnabled()
  await user.click(await button('Clear selected table'))
  expect(screen.queryByTestId('selected-table-bar')).not.toBeInTheDocument()
  expect(confirm()).toBeDisabled()
})

it('waits for the tables', async () => {
  open()
  expect(screen.getByTestId('table-step-loading')).toHaveTextContent('Loading tables…')
  await waitFor(() => expect(screen.queryByTestId('table-step-loading')).not.toBeInTheDocument())
})

it('says that a schema is empty', async () => {
  open('', { '/api/connections/shop/browse': { items: [] } })
  expect(await screen.findByText('Nothing here.')).toBeInTheDocument()
})

it('says why there are no tables', async () => {
  open('', { '/api/connections/shop/browse': undefined as unknown as Answer })
  expect(await screen.findByRole('alert')).toHaveTextContent('No answer for')
})
