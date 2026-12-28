import { describe, expect, it } from 'vitest'
import { follow, pageWords, readScope, writeScope, type Scope } from '../scope'

const day = (text: string) => new Date(`2026-${text}T00:00`)
const AUTUMN = { from: day('09-14'), to: day('12-13') }

const memory: Scope = {
  connection: 'one',
  range: { from: day('12-17'), to: day('12-23') },
  unit: 'day',
  filters: { country: 'France' },
  people: '[{"thread":[{"did":"signup"}]}]',
}
const read = (address: string) => readScope(new URLSearchParams(address), memory)

describe('readScope', () => {
  it('takes everything from the last question when the address says nothing', () => {
    expect(read('')).toEqual(memory)
  })

  it('believes an address that says when', () => {
    expect(read('conn=two&from=2026-09-14&to=2026-12-13&per=month&f_plan=Team|Pro')).toEqual({
      connection: 'two',
      range: AUTUMN,
      unit: 'month',
      filters: { plan: 'Team|Pro' },
      people: null,
    })
  })

  it('is about some people when the address says who', () => {
    expect(read('who=[{}]').people).toBe('[{}]')
    expect(read('from=2026-09-14&to=2026-12-13&who=[{}]').people).toBe('[{}]')
  })

  it('understands the conditions of older versions', () => {
    expect(read('from=2026-09-14&to=2026-12-13&filter_plan=Team').filters).toEqual({
      plan: 'Team',
    })
  })

  it('has no conditions when such an address has none', () => {
    expect(read('from=2026-09-14&to=2026-12-13').filters).toEqual({})
  })

  it('takes a unit that makes sense for the period', () => {
    expect(read('from=2026-09-14&to=2026-12-13&per=year').unit).toBe('week')
  })

  it('keeps the last unit when the address has a wrong one', () => {
    expect(read('per=century').unit).toBe('day')
  })
})

describe('writeScope', () => {
  const scope: Scope = {
    connection: 'one',
    range: AUTUMN,
    unit: 'week',
    filters: { country: 'France', plan: null },
    people: '[{}]',
  }

  it('says everything, and leaves the words of the page alone', () => {
    const address = writeScope(new URLSearchParams('by=plan&f_city=Lyon&period=all&who=x'), scope)
    expect(Object.fromEntries(address)).toEqual({
      by: 'plan',
      conn: 'one',
      from: '2026-09-14',
      to: '2026-12-13',
      per: 'week',
      f_country: 'France',
      who: '[{}]',
    })
    expect(writeScope(address, { ...scope, people: null }).has('who')).toBe(false)
  })

  it('comes back as it was', () => {
    const all = { ...scope, range: { from: null, to: null }, filters: { country: 'France' } }
    expect(readScope(writeScope(new URLSearchParams(), all), memory)).toEqual(all)
  })
})

describe('follow: the unit, when the period changes', () => {
  const AUTUMN_DAYS = { from: day('09-14'), to: day('12-13') }
  const MONTH = { from: day('11-14'), to: day('12-13') }

  it('is the best one again, when it was the best one', () => {
    expect(follow({ range: AUTUMN_DAYS, unit: 'week' }, MONTH)).toBe('day')
  })

  it('stays when somebody chose it', () => {
    expect(follow({ range: AUTUMN_DAYS, unit: 'day' }, MONTH)).toBe('day')
    expect(follow({ range: MONTH, unit: 'week' }, AUTUMN_DAYS)).toBe('week')
  })

  it('goes when it no longer makes sense', () => {
    expect(follow({ range: AUTUMN_DAYS, unit: 'month' }, MONTH)).toBe('day')
  })
})

it('knows the words of the page from the others', () => {
  const address = new URLSearchParams('conn=one&from=x&to=y&per=day&f_plan=Pro&who=z&start=A&end=B')
  expect(pageWords(address)).toBe('start=A&end=B')
})
