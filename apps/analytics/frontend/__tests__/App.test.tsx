import { render, screen } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { RootLayout } from '../App'

function Broken(): never {
  throw new Error('No rows')
}

it('has its own words for a crash, not those of the router', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const children = [{ path: '*', element: <Broken /> }]
  render(<RouterProvider router={createMemoryRouter([{ element: <RootLayout />, children }])} />)
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
    'This page stopped working'
  )
})
