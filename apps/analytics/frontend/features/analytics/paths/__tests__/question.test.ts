import { describe, expect, it } from 'vitest'
import { readQuestion, saidPause } from '../question'

const read = (address: string) => readQuestion(new URLSearchParams(address))

describe('readQuestion', () => {
  it('understands every word of an address', () => {
    const address =
      'start=Signed+up&end=Upgraded+plan&min=3&max=6&maxTime=2&timeUnit=hours&groupBy=session_id&top=20'
    expect(read(address)).toEqual({
      start: 'Signed up',
      end: 'Upgraded plan',
      least: 3,
      most: 6,
      pause: { length: 2, unit: 'hours' },
      oneVisit: true,
      top: 20,
    })
  })

  it('asks for the first hundred ways of five steps when nothing is said', () => {
    expect(read('')).toEqual({
      start: null,
      end: null,
      least: null,
      most: 5,
      pause: null,
      oneVisit: false,
      top: 100,
    })
  })

  it('stays within what the server can answer', () => {
    expect(read('start=a&end=b&min=12&max=40&maxTime=0&timeUnit=years&top=999')).toMatchObject({
      least: 10,
      most: 10,
      pause: null,
      top: 100,
    })
  })

  it('never asks for more steps than it allows', () => {
    expect(read('start=a&end=b&min=7&max=4')).toMatchObject({ least: 4, most: 4 })
  })

  it('has no shortest way when one end is open: a tree needs every step', () => {
    expect(read('start=a&min=4').least).toBeNull()
  })
})

describe('saidPause', () => {
  it('counts one as one', () => {
    expect([
      saidPause({ length: 30, unit: 'minutes' }),
      saidPause({ length: 1, unit: 'days' }),
    ]).toEqual(['30 minutes', '1 day'])
  })
})
