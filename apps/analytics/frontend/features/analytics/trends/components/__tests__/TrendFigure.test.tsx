import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Property } from '@/lib/conditions'
import type { Granularity } from '@/types'
import { trendOf } from '../../answer'
import { measuresOf } from '../../measures'
import { TrendFigure } from '../TrendFigure'

const PLAN: Property = { name: 'plan', label: 'plan', category: 'other' }
const [EVENTS, PEOPLE, AVERAGE, TOTAL] = measuresOf([{ value: 'price', label: 'Price' }], [PLAN])
const TWENTY = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`Plan ${i + 1}`, 40 - i]))

interface Asked {
  measure?: typeof EVENTS
  split?: Property | null
  whole?: number
  unit?: Granularity
}

/** The answer of one week, with a number for each plan. */
const answer = (byPlan: Record<string, number>, asked: Asked = {}) => {
  const { measure = EVENTS, split = PLAN, whole, unit = 'week' } = asked
  const week = '2026-09-14'
  const rows = Object.entries(byPlan).map(([plan, n]) => ({ week, plan, [measure.column]: n }))
  const trend = trendOf({
    measure,
    split,
    unit,
    period: null,
    now: new Date('2026-12-23T10:02'),
    parts: rows,
    whole: whole === undefined ? undefined : [{ week, [measure.column]: whole }],
  })
  const paint = (name: string) => (name === 'Team' ? 'gold' : 'gray')
  const shown = { measure, split, unit, period: null }
  return <TrendFigure {...{ shown, trend, paint, sew }} zoom={() => vi.fn()} />
}
const sew = vi.fn()
/** The colours of the lines, once it is drawn. */
const figure = (measure: typeof EVENTS, byPlan: Record<string, number>, whole?: number) => {
  const { container } = render(answer(byPlan, { measure, whole }))
  const lines = container.querySelectorAll<SVGElement>('svg g[style], svg circle[style]')
  return [...new Set([...lines].map(({ style }) => style.stroke).filter(Boolean))]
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
    expect(screen.getByRole('group', { name: /^All events over time/ })).toBeInTheDocument()
  })

  it('draws the curve alone when nothing separates them', () => {
    render(answer({ Team: 30 }, { split: null }))
    expect([screen.getAllByRole('group').length, screen.queryAllByRole('listitem')]).toEqual([
      1,
      [],
    ])
  })

  it('stays the same figure when the question changes: that is how it can move', () => {
    const { rerender } = render(answer({ Team: 30 }))
    const before = screen.getByRole('group')
    rerender(answer({ Team: 30 }, { split: null }))
    expect(screen.getByRole('group')).toBe(before)
  })
})
