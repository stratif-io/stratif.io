import { act, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import * as api from '@/lib/api/queries'
import type { FilterConfig, SchemaConfig } from '@/types'
import { EventsPage } from '../EventsPage'

vi.mock('@/lib/api/queries')
vi.mock('@/stores', () => ({
  useAppStore: () => ({ activeConnectionId: 'c1', activeFilters: {}, dateRange: {} }),
}))

const country = { id: 'p1', name: 'country', path: 'country', type: 'string' }
const browser = { id: 'p2', name: 'browser', path: 'browser', type: 'string' }

it('shows the properties that have a filter, even when the filters answer last', async () => {
  let answer!: (filters: FilterConfig) => void
  vi.mocked(api.fetchFilterConfig).mockReturnValue(new Promise((resolve) => (answer = resolve)))
  vi.mocked(api.fetchSchemaConfig).mockResolvedValue({
    custom_properties: [country, browser],
  } as SchemaConfig)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EventsPage />
    </QueryClientProvider>,
    { wrapper: MemoryRouter }
  )
  await waitFor(() => expect(api.fetchFieldOptions).toHaveBeenCalled()) // the schema is there
  await act(async () =>
    answer({ filter_fields: [{ ref: 'p1', field: '', label: 'Country' }] } as FilterConfig)
  )
  expect(await screen.findByText('4 values')).toBeVisible()
})
