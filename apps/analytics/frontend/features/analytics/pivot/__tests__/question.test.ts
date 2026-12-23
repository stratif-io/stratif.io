import { describe, expect, it } from 'vitest'
import { measuresOf } from '../../trends/measures'
import { readPivot, saidMeasures } from '../question'

const read = (address: string) => readPivot(new URLSearchParams(address), 'week')

describe('readPivot', () => {
  it('starts with events and people, and a row for each unit', () => {
    expect(read('')).toEqual({
      measures: ['count_events', 'unique_users'],
      rows: ['week'],
      columns: [],
    })
  })

  it('takes the words of the address', () => {
    expect(read('measures=avg:price&rows=plan,country&columns=week')).toEqual({
      measures: ['avg:price'],
      rows: ['plan', 'country'],
      columns: ['week'],
    })
  })

  it('can have a single row', () => {
    expect(read('rows=').rows).toEqual([])
  })

  it('understands the addresses of older versions', () => {
    expect(read('from_trend=1&measure=unique_users&breakdown=plan')).toEqual({
      measures: ['unique_users'],
      rows: ['week'],
      columns: ['plan'],
    })
  })

  it('has no property both in rows and in columns', () => {
    expect(read('rows=plan&columns=plan,country').columns).toEqual(['country'])
  })
})

describe('saidMeasures', () => {
  const [EVENTS, PEOPLE, AVERAGE, , , LARGEST] = measuresOf(
    [{ value: 'price', label: 'Price' }],
    []
  )

  it('counts things', () => {
    expect(saidMeasures([EVENTS, PEOPLE])).toEqual({
      before: 'How many',
      words: 'events and people',
    })
  })

  it('counts things, then says how high others are', () => {
    expect(saidMeasures([EVENTS, AVERAGE, LARGEST])).toEqual({
      before: 'How many',
      words: 'events, the average price and the largest price',
    })
  })

  it('can do it the other way round', () => {
    expect(saidMeasures([AVERAGE, EVENTS])).toEqual({
      before: 'What is the',
      words: 'average price and how many events',
    })
  })
})
