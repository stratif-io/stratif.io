import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { ComponentProps } from 'react'
import { DashboardLayout } from '../DashboardLayout'

function renderLayout(props: ComponentProps<typeof DashboardLayout>) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <DashboardLayout {...props} />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

it('shows the links that the host app adds under the pages', () => {
  const docs = { key: 'docs', label: 'Docs', icon: null, onClick: () => {} }
  renderLayout({ footerSections: [{ label: '', items: [docs] }] })
  expect(screen.getByRole('button', { name: 'Docs' })).toBeInTheDocument()
})

it('leaves out the pages that the host app does not offer', () => {
  renderLayout({ hidden: ['/connections'] })
  expect(screen.queryByRole('button', { name: 'Connections' })).not.toBeInTheDocument()
})

it('shows the account menu of the host app', () => {
  renderLayout({ account: <button>Ada Lovelace</button> })
  expect(screen.getByRole('button', { name: 'Ada Lovelace' })).toBeInTheDocument()
})
