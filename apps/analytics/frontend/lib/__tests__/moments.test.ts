import { expect, it } from 'vitest'
import { saidDay, saidMoment } from '../moments'

const NOW = new Date('2026-12-23T10:02')

it('has the year when it is not this one', () => {
  const days = ['2026-01-01T00:00:00Z', '2025-12-31T23:59:59Z'].map(Date.parse)
  expect(days.map((day) => saidDay(day, NOW))).toEqual(['Jan 1', 'Dec 31, 2025'])
})

it('reads a moment as the warehouse wrote it, whatever its form', () => {
  const written = ['2026-03-08T02:30:00', '2026-03-08 02:30:00.571', '1765670151']
  expect(written.map((moment) => saidMoment(moment, NOW))).toEqual([
    'Mar 8 at 02:30',
    'Mar 8 at 02:30',
    '1765670151',
  ])
})
