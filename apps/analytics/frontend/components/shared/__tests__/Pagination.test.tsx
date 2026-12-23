import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Pagination } from '../Pagination'

const show = (page: number, total: number, onPage = vi.fn()) => {
  render(<Pagination page={page} size={50} total={total} onPage={onPage} />)
  return onPage
}
const off = () =>
  screen
    .getAllByRole('button')
    .filter((button) => button.matches(':disabled'))
    .map((button) => button.getAttribute('aria-label'))

describe('Pagination', () => {
  it('says which rows are there', () => {
    show(25, 1204)
    expect(screen.getByRole('navigation', { name: 'Pages' })).toHaveTextContent(
      '1,201–1,204 of 1,204'
    )
  })

  it('goes one page further, or to the end', async () => {
    const onPage = show(3, 1204)
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await userEvent.click(screen.getByRole('button', { name: 'Last page' }))
    expect(onPage.mock.calls).toEqual([[4], [25]])
  })

  it('cannot go before the first page, or after the last one', () => {
    show(1, 100)
    expect(off()).toEqual(['First page', 'Previous page'])
  })

  it('is not there when everything is on one page', () => {
    show(1, 50)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})
