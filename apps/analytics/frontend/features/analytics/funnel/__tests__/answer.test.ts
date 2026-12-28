import { describe, expect, it } from 'vitest'
import { countsOf, funnelOf } from '../answer'

const rows = (...users: number[]) =>
  users.map((people, i) => ({
    event: ['Signed up', 'Created project', 'Invited teammate'][i],
    users: people,
    occurrences: 2 * people,
  }))

describe('funnelOf', () => {
  it('says where most people stop', () => {
    expect(funnelOf(rows(5148, 4032, 1511))).toEqual({
      title: '2,521 people stop before “Invited teammate”',
      detail: 'That is 63% of those who got that far. 1,511 of 5,148 go all the way, 29.4%.',
      worst: 2,
      steps: [
        { name: 'Signed up', users: 5148, lost: 0, times: 10_296 },
        { name: 'Created project', users: 4032, lost: 1116, times: 8064 },
        { name: 'Invited teammate', users: 1511, lost: 2521, times: 3022 },
      ],
    })
  })

  it('counts one person as one', () => {
    expect(funnelOf(rows(3, 2)).title).toBe('1 person stops before “Created project”')
  })

  it.each([
    ['Paid', '1 person stops before doing “Paid” again'],
    ['/demo', '1 person stops before seeing /demo again'],
  ])('says when they had already done it: %s', (event, title) => {
    expect(funnelOf(rows(3, 2).map((row) => ({ ...row, event }))).title).toBe(title)
  })

  it.each([
    ['Paid', '1 person did not go on to do “Paid” again by Nov 30'],
    ['/demo', '1 person did not go on to see /demo again by Nov 30'],
  ])('says until when it looked: some may have gone on later: %s', (event, title) => {
    const twice = rows(3, 2).map((row) => ({ ...row, event }))
    expect(funnelOf(twice, ' by Nov 30').title).toBe(title)
  })

  it('only speaks of those who got that far: many others did not do it either', () => {
    expect(funnelOf(rows(100, 80, 20), ' by Nov 30')).toMatchObject({
      title: '60 people did not go on to “Invited teammate” by Nov 30',
      detail: 'That is 75% of those who got that far. 20 of 100 go all the way, 20.0%.',
    })
  })

  it('has no worst step when everybody goes on', () => {
    expect(funnelOf(rows(12, 12))).toMatchObject({
      title: 'Everybody goes all the way',
      detail: '12 people did every step.',
      worst: -1,
    })
  })

  it('says when nobody has started', () => {
    expect(funnelOf(rows(0, 0))).toMatchObject({
      title: 'Nobody did “Signed up” here',
      detail: 'Take a longer period, fewer conditions, or another first step.',
      worst: -1,
    })
  })

  describe('with a step that people can skip', () => {
    // Of 100 people at the checkout, some have a payment that is refused.
    const paid = (
      refused: number,
      went_on: number,
      users: number,
      [event, next] = ['Payment refused', 'Paid']
    ) =>
      funnelOf([
        { event: 'Opened checkout', users: 100, occurrences: 100 },
        { event, users: refused, occurrences: 50, optional: true, went_on },
        { event: next, users, occurrences: 90 },
      ])

    it('says how many go on after it', () => {
      expect(paid(40, 10, 58)).toMatchObject({
        title: 'After “Payment refused”, 25% go on to “Paid”',
        detail: 'That is 10 of 40 people. 58 of 100 go all the way, 58%.',
      })
    })

    it('loses nobody there', () => {
      expect(paid(40, 10, 58).steps.map(({ lost }) => lost)).toEqual([0, 0, 42])
    })

    it.each([
      [40, 0, 'After “Payment refused”, nobody goes on to “Paid”'],
      [40, 40, 'After “Payment refused”, everybody goes on to “Paid”'],
      [1, 1, 'After “Payment refused”, everybody goes on to “Paid”'],
    ])('knows that %d did it, and that %d went on', (refused, wentOn, title) => {
      expect(paid(refused, wentOn, 80).title).toBe(title)
    })

    it('says where people stop when nobody did it', () => {
      expect(paid(0, 0, 80)).toMatchObject({
        title: '20 people stop before “Paid”',
        detail: 'Nobody did “Payment refused” on the way. 80 of 100 go all the way, 80%.',
      })
    })

    it('says when it is something that they had already done', () => {
      const again = ['Opened checkout', 'Paid']
      expect(paid(40, 10, 58, again).title).toBe(
        'After “Opened checkout” again, 25% go on to “Paid”'
      )
      expect(paid(0, 0, 58, again).detail).toMatch(
        /^Nobody did “Opened checkout” again on the way\./
      )
      expect(paid(40, 10, 58, ['Payment refused', 'Opened checkout']).title).toBe(
        'After “Payment refused”, 25% go on to “Opened checkout” again'
      )
    })

    it('counts, for each step, who could do it', () => {
      const steps = [{ name: 'Checkout' }, { name: 'Refused', optional: true }, { name: 'Paid' }]
      expect(countsOf(steps, { users: [100, 40, 58], went_on: [null, 10, null] })).toEqual([
        { name: 'Checkout', users: 100, of: undefined, step: 0 },
        { name: 'Refused', users: 40, of: 100, step: 1 },
        { name: 'Refused, then Paid', users: 10, of: 40 },
        { name: 'Paid without Refused', users: 48, of: 100 },
        { name: 'Paid', users: 58, of: 100, step: 2 },
      ])
    })
  })

  it.each([
    [[3, 2], '1 person stops before /pricing'],
    [[0, 0], 'Nobody saw /demo here'],
  ])('knows that a page is seen, not done: %j', (users, title) => {
    const pages = rows(...users).map((row, i) => ({ ...row, event: ['/demo', '/pricing'][i] }))
    expect(funnelOf(pages).title).toBe(title)
  })
})
