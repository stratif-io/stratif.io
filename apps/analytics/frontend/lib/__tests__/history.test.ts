import { describe, expect, it } from 'vitest'
import { historyOf } from '../history'

const TODAY = new Date('2026-12-23T10:02')
const day = (text: string) => new Date(`${text}T00:00`)
const COUNTS = new Map([
  ['2024-12-25', 7],
  ['2026-12-10', 1],
  ['2026-12-16', 2],
  ['2026-12-17', 3],
  ['2026-12-23', 4],
])
const autumn = { from: day('2026-09-14'), to: day('2026-12-13') }

describe('historyOf', () => {
  it('adds up the days in weeks, the last one ends today', () => {
    const { days, values } = historyOf(COUNTS, autumn, TODAY)
    expect([days, values.length, values.slice(-2)]).toEqual([371, 53, [3, 7]])
  })

  it('shows two years when the period starts before the last one', () => {
    const { days, values } = historyOf(COUNTS, { ...autumn, from: day('2025-03-01') }, TODAY)
    expect([days, values.length, values.slice(0, 2)]).toEqual([742, 106, [0, 7]])
  })

  it('goes back to the first event when the period does', () => {
    expect(historyOf(COUNTS, { from: null, to: null }, TODAY).days).toBe(742)
  })

  it('names the months, and the year when it changes', () => {
    const { marks } = historyOf(COUNTS, autumn, TODAY)
    expect(marks.slice(0, 3)).toEqual([
      { at: 14, label: '2026' },
      { at: 45, label: 'Feb' },
      { at: 73, label: 'Mar' },
    ])
  })

  it('names one month out of three over two years', () => {
    const { marks } = historyOf(COUNTS, { from: null, to: null }, TODAY)
    expect(marks.map(({ label }) => label).slice(0, 5)).toEqual([
      '2025',
      'Apr',
      'Jul',
      'Oct',
      '2026',
    ])
  })

  it('finds the place of a day, inside the strip', () => {
    const { at } = historyOf(COUNTS, autumn, TODAY)
    expect([at(day('2026-12-23')), at(autumn.from), at(day('2020-01-01'))]).toEqual([370, 270, 0])
  })
})
