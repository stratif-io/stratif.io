import { describe, expect, it } from 'vitest'
import { suggestSteps } from '../steps'

const event = (name: string, events: number, people: number) => ({ name, events, people })

describe('suggestSteps', () => {
  it('takes what people do about once, the most common first', () => {
    const steps = suggestSteps([
      event('Completed task', 17_000, 980),
      event('Signed up', 1300, 1300),
      event('Created project', 1000, 1000),
      event('Viewed pricing', 330, 300),
      event('Invited teammate', 320, 319),
      event('Upgraded plan', 210, 210),
    ])
    expect(steps).toEqual(['Signed up', 'Created project', 'Invited teammate', 'Upgraded plan'])
  })

  it('leaves out what almost nobody does', () => {
    const steps = suggestSteps([
      event('Opened app', 5000, 1000),
      event('Paid', 40, 40),
      event('Closed account', 9, 9),
    ])
    expect(steps).toEqual(['Opened app', 'Paid'])
  })

  it('has nothing to say about a single event', () => {
    expect([suggestSteps([]), suggestSteps([event('Opened app', 5000, 1000)])]).toEqual([[], []])
  })
})
