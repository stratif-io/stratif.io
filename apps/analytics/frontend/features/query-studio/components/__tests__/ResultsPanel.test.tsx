import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { QueryStudioResponse } from '@/types'
import { ResultsPanel } from '../ResultsPanel'

const answer = (change: Partial<QueryStudioResponse> = {}): QueryStudioResponse => ({
  columns: ['id', 'name'],
  rows: [[1, 'row 1']],
  execution_time_ms: 12,
  error: null,
  ...change,
})
const many = (rows: number) =>
  answer({ rows: Array.from({ length: rows }, (_, i) => [i + 1, `row ${i + 1}`]) })
const show = (result: QueryStudioResponse | undefined, isRunning = false) =>
  render(<ResultsPanel result={result} isRunning={isRunning} />)
const cells = () => screen.getAllByRole('cell').map((cell) => cell.textContent)

describe('the rows of a query', () => {
  it('are counted, under the names of their columns', () => {
    show(many(39))
    expect(screen.getByText('39 rows in 12 ms')).toBeVisible()
    expect(screen.getAllByRole('columnheader').map((head) => head.textContent)).toEqual([
      'id',
      'name',
    ])
    expect(screen.getAllByRole('row')).toHaveLength(40)
  })

  it.each([
    ['a while', 2380, '1 row in 2.4 s'],
    ['no time', 0, '1 row in under 1 ms'],
  ])('can take %s', (_, execution_time_ms, said) => {
    show(answer({ execution_time_ms }))
    expect(screen.getByText(said)).toBeVisible()
  })

  it('come fifty at a time', async () => {
    show(many(120))
    expect(screen.getByText('row 50')).toBeInTheDocument()
    expect(screen.queryByText('row 51')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Last page' }))
    expect(screen.getByText('row 120')).toBeInTheDocument()
    expect(screen.getByText('101–120 of 120')).toBeVisible()
  })

  it('start at the first page again with another query', async () => {
    const { rerender } = show(many(120))
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    rerender(<ResultsPanel result={many(60)} isRunning={false} />)
    expect(screen.getByText('row 1')).toBeInTheDocument()
  })

  it('can be none', () => {
    show(answer({ rows: [] }))
    expect(screen.getByText('0 rows in 12 ms')).toBeVisible()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})

describe('a cell', () => {
  it('has its numbers on the right, easy to read unless they are names', () => {
    show(answer({ columns: ['year', 'user_id', 'events'], rows: [[2026, 104233, 14694.5]] }))
    expect(cells()).toEqual(['2026', '104233', '14,694.5'])
    expect(screen.getByRole('columnheader', { name: 'events' })).toHaveClass('text-right')
  })

  it('keeps every digit', () => {
    show(answer({ columns: ['share'], rows: [[0.123456789]] }))
    expect(cells()).toEqual(['0.123456789'])
  })

  it('says null, which is not an empty text', () => {
    show(answer({ columns: ['a', 'b'], rows: [[null, '']] }))
    expect(cells()).toEqual(['null', ''])
  })

  it('opens what is long, in lines when it is JSON', async () => {
    show(answer({ columns: ['data', 'text'], rows: [[{ key: 'value' }, '{"plan": "Team"}']] }))
    const [data, text] = screen.getAllByRole('cell')
    expect(data).toHaveTextContent('{"key":"value"}')
    await userEvent.click(within(data).getByRole('button', { name: 'Expand' }))
    await userEvent.click(within(text).getByRole('button', { name: 'Expand' }))
    expect([data.textContent, text.textContent]).toEqual([
      '{\n  "key": "value"\n}',
      '{\n  "plan": "Team"\n}',
    ])
    await userEvent.click(within(data).getByRole('button', { name: 'Collapse' }))
    expect(data).toHaveTextContent('{"key":"value"}')
  })

  it('stays as it is when it is short', () => {
    show(answer({ columns: ['flag', 'name'], rows: [[true, 'zoe']] }))
    expect(cells()).toEqual(['true', 'zoe'])
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('no row', () => {
  it('is there before the first query', () => {
    show(undefined)
    expect(screen.getByText('What it finds will be here.')).toBeVisible()
  })

  it('is there when the warehouse did not understand: it says why, line by line', () => {
    const error = 'Binder Error: no column "nope"\n\nLINE 1: SELECT nope\n               ^'
    show(answer({ columns: [], rows: [], error }))
    expect(screen.getByRole('alert').querySelector('pre')!.textContent).toBe(error)
  })
})

it('keeps the rows before while a query runs, and says that they are old', () => {
  show(many(2), true)
  expect(screen.getByRole('table')).toHaveClass('opacity-40')
})
