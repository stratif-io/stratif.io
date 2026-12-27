import { describe, expect, it } from 'vitest'
import { funnelOf } from '../answer'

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

  it.each([
    [[3, 2], '1 person stops before /pricing'],
    [[0, 0], 'Nobody saw /demo here'],
  ])('knows that a page is seen, not done: %j', (users, title) => {
    const pages = rows(...users).map((row, i) => ({ ...row, event: ['/demo', '/pricing'][i] }))
    expect(funnelOf(pages).title).toBe(title)
  })
})
