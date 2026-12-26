import { fireEvent, screen } from '@testing-library/react'
import { matchRoutes, useLocation } from 'react-router-dom'
import { Sidebar } from '@/components/layout/Sidebar'
import { pages } from '@/pages'
import { openAt } from '@/test/app'

function CurrentPage() {
  return <output>{matchRoutes(pages, useLocation())?.[0].route.path}</output>
}

/** An analysis comes from the server, and the foot of the menu leads to the others. */
const ELSEWHERE = ['/analysis/:id', '/connections', '/connections/new', '/query-log']

it.each(pages.filter(({ path }) => !ELSEWHERE.includes(path)))(
  'opens $name from the menu',
  (page) => {
    openAt(
      '/',
      <>
        <Sidebar />
        <CurrentPage />
      </>
    )
    fireEvent.click(screen.getByRole('link', { name: page.name }))
    expect(screen.getByRole('status')).toHaveTextContent(page.path)
  }
)
