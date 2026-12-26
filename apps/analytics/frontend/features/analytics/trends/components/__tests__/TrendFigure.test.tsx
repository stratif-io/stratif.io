import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Property } from '@/lib/conditions'
import { trendOf } from '../../answer'
import { measuresOf } from '../../measures'
import { TrendFigure } from '../TrendFigure'

const PLAN: Property = { name: 'plan', label: 'plan', category: 'other' }
const [EVENTS, PEOPLE, AVERAGE, TOTAL] = measuresOf([{ value: 'price', label: 'Price' }], [PLAN])
const TWENTY = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`Plan ${i + 1}`, 40 - i]))

/** The figure of one week, with a number for each plan. */
const figure = (measure: typeof EVENTS, byPlan: Record<string, number>, whole?: number) => {
  const week = '2026-09-14'
  const rows = Object.entries(byPlan).map(([plan, n]) => ({ week, plan, [measure.column]: n }))
  const trend = trendOf({
    measure,
    split: PLAN,
    unit: 'week',
    period: null,
    now: new Date('2026-12-23T10:02'),
    parts: rows,
    whole: whole === undefined ? undefined : [{ week, [measure.column]: whole }],
  })
  const { container } = render(
    <TrendFigure
      shown={{ measure, split: PLAN, unit: 'week' }}
      trend={trend}
      paint={(name) => (name === 'Team' ? 'gold' : 'gray')}
    />
  )
  const lines = container.querySelectorAll<SVGElement>('svg g[style], svg circle[style]')
  return [...new Set([...lines].map(({ style }) => style.stroke))]
}
const names = () => screen.getAllByRole('listitem').map((item) => item.querySelector('b')?.title)

describe('TrendFigure', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  })
  afterEach(() => vi.restoreAllMocks())

  it('draws rings under everything, each value in its colour', () => {
    const inks = figure(EVENTS, { Team: 30, Free: 10 })
    expect([names(), inks]).toEqual([
      ['All events', 'Team', 'Free'],
      ['hsl(var(--data))', 'gold', 'gray'],
    ])
  })

  it('calls a sum by its name: it is not all of something', () => {
    figure(TOTAL, { Team: 30, Free: 10 })
    expect(names()[0]).toBe('Total price')
  })

  it('does not add up people who are in several plans', () => {
    figure(PEOPLE, TWENTY, 50)
    expect(screen.getByText(/others are not drawn/)).toBeInTheDocument()
  })

  it('draws twelve averages at the most, each value in its colour', () => {
    const inks = figure(AVERAGE, { Team: 41, ...TWENTY })
    expect([screen.getAllByRole('group').length, inks]).toEqual([12, ['gold', 'gray']])
  })

  it('draws an empty curve when no value has a number', () => {
    figure(EVENTS, {})
    expect(screen.getByRole('group', { name: /^Events per week/ })).toBeInTheDocument()
  })
})
