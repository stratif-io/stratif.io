import { fireEvent, screen } from '@testing-library/react'
import { matchRoutes, useLocation } from 'react-router-dom'
import { Sidebar } from '@/components/layout/Sidebar'
import { pages } from '@/pages'
import { openAt } from '@/test/app'

function CurrentPage() {
  return <output>{matchRoutes(pages, useLocation())?.[0].route.path}</output>
}

it.each([
  ['Overview', '/dashboard'],
  ['Trends', '/trends'],
  ['Funnel', '/funnel'],
  ['Cohorts', '/retention'],
  ['Paths', '/paths'],
  ['People', '/people'],
  ['Events', '/events'],
  ['SQL', '/query-studio'],
  ['Setup', '/connections/:id/:tab?'],
])('opens %s from the menu', (name, path) => {
  openAt(
    '/',
    <>
      <Sidebar />
      <CurrentPage />
    </>
  )
  fireEvent.click(screen.getByRole('link', { name }))
  expect(screen.getByRole('status')).toHaveTextContent(path)
})
