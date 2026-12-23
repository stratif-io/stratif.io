import { beforeEach, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useAppStore } from '@/stores'
import { NotFoundPage } from '../NotFoundPage'

beforeEach(() => {
  render(<NotFoundPage />, {
    wrapper: ({ children }) => (
      <MemoryRouter initialEntries={['/trend?per=week']}>{children}</MemoryRouter>
    ),
  })
})

it('says which address is wrong', () => {
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('There is nothing at /trend')
  expect(document.title).toBe('Not found — stratif.io')
})

it('has the theme of the app', () => {
  act(() => useAppStore.setState({ theme: 'dark' }))
  expect(document.documentElement).toHaveClass('dark')
})

it('leads to the overview and to the documentation, and nowhere else', () => {
  const links = screen
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')])
  expect(links).toEqual([
    ['Back to the overview', '/dashboard'],
    ['Read the documentation', 'https://docs.stratif.io'],
  ])
})
