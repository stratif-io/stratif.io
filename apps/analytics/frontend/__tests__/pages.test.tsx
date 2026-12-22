import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, matchRoutes, useLocation } from 'react-router-dom'
import { TooltipProvider } from '@stratif-io/design-system'
import { Sidebar } from '@/components/layout'
import { pages } from '@/pages'

function CurrentPage() {
  return <output>{matchRoutes(pages, useLocation())?.[0].route.path}</output>
}

it.each([
  ['Mission Control', '/dashboard'],
  ['Trends', '/trends'],
  ['Retention', '/retention'],
  ['Journey', '/paths'],
  ['Funnel', '/funnel'],
  ['People', '/people'],
  ['Events', '/events'],
  ['Pivot', '/pivot'],
  ['SQL Studio', '/query-studio'],
  ['Connections', '/connections'],
])('opens %s from the sidebar', (title, path) => {
  render(
    <MemoryRouter initialEntries={['/']}>
      <TooltipProvider>
        <Sidebar />
        <CurrentPage />
      </TooltipProvider>
    </MemoryRouter>
  )
  fireEvent.click(screen.getByRole('button', { name: title }))
  expect(screen.getByRole('status')).toHaveTextContent(path)
})
