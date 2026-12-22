import { lazy, type ComponentType } from 'react'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { RootLayout } from '../App'

const downloadOtherPage = vi.hoisted(() => vi.fn())
vi.mock('@/pages', () => ({ pages: [{ load: downloadOtherPage }] }))

function open(FirstPage: ComponentType) {
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<RootLayout />}>
          <Route index element={<FirstPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

afterEach(() => downloadOtherPage.mockClear())

it('does not download the other pages while the first one is on its way', () => {
  open(lazy(() => new Promise<never>(() => {})))
  expect(downloadOtherPage).not.toHaveBeenCalled()
})

it('downloads the other pages once the first one is there', () => {
  open(() => <p>First page</p>)
  expect(downloadOtherPage).toHaveBeenCalledOnce()
})
