import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchPivot } from '@/lib/api'
import { openPage, type Answer } from '@/test/app'
import { useAsk } from '../useAsk'
import { useCompared } from '../useAnswer'
import type { Asked } from '../useScope'

const AUTUMN = '/trends?from=2026-09-14&to=2026-12-13'
const events = (count_events: number) => ({ data: [{ count_events }] })

const count = (asked: Asked) =>
  fetchPivot({ row_dimensions: [], measures: ['count_events'], ...asked })

function Probe() {
  const ask = useAsk()
  const { now, before } = useCompared('trend', [], count, count)
  const said = (answer?: Awaited<ReturnType<typeof fetchPivot>> | null) =>
    answer && answer.data[0].count_events
  return (
    <button onClick={() => ask({ filters: { country: 'France' } })}>
      {String(said(now.data))} after {String(said(before))}
    </button>
  )
}
const open = (answer: Answer, days: Answer = { data: [{ date: '2024-12-25', count_events: 1 }] }) =>
  openPage(<Probe />, AUTUMN, { '/api/pivot?': answer, '/api/pivot?date': days })
const isNow = (asked: URLSearchParams) => asked.get('end_date') === '2026-12-13'

afterEach(() => vi.useRealTimers())

describe('useCompared', () => {
  it('asks about the period and the one before', async () => {
    open((asked) => events(isNow(asked) ? 12 : 8))
    expect(await screen.findByText('12 after 8')).toBeInTheDocument()
  })

  it('has nothing to compare with when the warehouse starts too late', async () => {
    open(events(12), { data: [{ date: '2026-08-01', count_events: 1 }] })
    expect(await screen.findByText('12 after null')).toBeInTheDocument()
  })

  it('never compares the answers of two different questions', async () => {
    const never = new Promise<object>(() => {})
    const { user } = open((asked) => {
      if (!asked.has('filters')) return events(isNow(asked) ? 12 : 8)
      return isNow(asked) ? events(5) : never
    })
    await user.click(await screen.findByText('12 after 8'))
    expect(await screen.findByText('5 after undefined')).toBeInTheDocument()
  })
})
