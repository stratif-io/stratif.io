import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/conditions'
import { groupsOf } from '../groups'

const country: Property = { name: 'country', label: 'country', category: 'geography' }
const STEPS = ['Signed up', 'Created project', 'Invited teammate']
type Asked = Parameters<typeof groupsOf>[0]

const FRANCE = { value: 'FR', users: [400, 200, 40] }
const SPAIN = { value: 'ES', users: [600, 480, 240] }
const REST = { groups: 2, users: [500, 100, 0] }
/** Everybody is in one of the groups, or in the others. */
const answer = ({ groups = [SPAIN, FRANCE], others = null, ...more }: Partial<Asked> = {}) => {
  const all = [...groups, ...(others ? [others] : [])]
  const did = (i: number) => all.reduce((sum, { users }) => sum + users[i], 0)
  const data = STEPS.map((event, i) => ({ event, users: did(i) }))
  return { by: country, data, groups, others, compared: groups.length, apart: [], ...more }
}
const apart = (group: string | null, from_step: number, to_step: number) => ({
  apart: [{ group, from_step, to_step }],
})
const says = (asked: Asked, chosen: string | null = null) => {
  const { title, detail } = groupsOf(asked, chosen)
  return [title, detail]
}

describe('groupsOf', () => {
  it('says where a group stops more than the others', () => {
    expect(says(answer(apart('FR', 2, 3)))).toEqual([
      'In France, 20% go from “Created project” to “Invited teammate”, against 50% of the others',
      '40 of 400 go all the way, 10%, against 40% of the others.',
    ])
  })

  it('and that it goes as far as the others in the end', () => {
    const groups = [SPAIN, { value: 'FR', users: [400, 200, 160] }]
    expect(says(answer({ ...apart('FR', 1, 2), groups }))[1]).toBe(
      '160 of 400 go all the way, 40%, like the others.'
    )
  })

  it('compares it with all the others, those that nobody has named too', () => {
    expect(says(answer({ ...apart('FR', 1, 3), others: REST }))[0]).toBe(
      'In France, 10% go all the way, against 22% of the others'
    )
  })

  it('or that it stops more on the whole way', () => {
    expect(says(answer(apart('FR', 1, 3)))).toEqual([
      'In France, 10% go all the way, against 40% of the others',
      'That is 40 of 400 people.',
    ])
  })

  it('names both steps when there are only two', () => {
    const data = answer().data.slice(0, 2)
    expect(says(answer({ ...apart('FR', 1, 2), data }))).toEqual([
      'In France, 50% go from “Signed up” to “Created project”, against 80% of the others',
      'That is 200 of 400 people.',
    ])
  })

  it('says when none of them is far from the others', () => {
    expect(says(answer())).toEqual([
      'Country makes no clear difference',
      '280 of 1,000 go all the way, 28%.',
    ])
  })

  it('says that it compares nothing when each one has its own value', () => {
    const cart: Property = { name: 'cart_value', label: 'cart value', category: 'other' }
    const groups = ['15.38', '19.99', '25.32'].map((value) => ({ value, users: [2, 1, 1] }))
    const others = { groups: 380, users: [469, 300, 265] }
    expect(says(answer({ by: cart, groups, others, compared: 0 }))).toEqual([
      'Too few people to compare by cart value',
      'The most common one has 2 of 475 people. 268 of 475 go all the way, 56%.',
    ])
  })

  it('does not call the people who have none the most common value', () => {
    const groups = [
      { value: null, users: [300, 200, 100] },
      { value: 'FR', users: [4, 2, 1] },
    ]
    const others = { groups: 90, users: [96, 60, 19] }
    const most = (asked: Partial<Asked>) => says(answer({ ...asked, others, compared: 0 }))[1]
    expect(most({ groups })).toBe(
      'The most common one has 4 of 400 people. 120 of 400 go all the way, 30%.'
    )
    expect(most({ groups: groups.slice(0, 1) })).toBe('119 of 396 go all the way, 30%.')
  })

  it('says when they do the same thing again', () => {
    const again = (event: string) => {
      const events = [event, event, 'Paid']
      const data = answer().data.map(({ users }, i) => ({ event: events[i], users }))
      return says(answer({ ...apart('FR', 1, 2), data }))[0]
    }
    expect(again('Paid')).toBe('In France, 50% do “Paid” again, against 80% of the others')
    expect(again('/demo')).toBe('In France, 50% see /demo again, against 80% of the others')
    const data = answer().data.map((step, i) => ({ ...step, event: ['Paid', '/demo', 'Paid'][i] }))
    expect(says(answer({ ...apart('FR', 2, 3), data }))[0]).toBe(
      'In France, 20% go from /demo to “Paid” again, against 50% of the others'
    )
  })

  describe('around a step that people can skip', () => {
    const data = [
      { event: 'Opened checkout', users: 1000 },
      { event: 'Payment refused', users: 200, optional: true, went_on: 50 },
      { event: 'Paid', users: 700 },
    ]
    const groups = [
      { value: 'ES', users: [600, 60, 540], went_on: [null, 44, null] },
      { value: 'FR', users: [400, 140, 160], went_on: [null, 6, null] },
    ]
    const around = (more = {}) => says(answer({ data, groups, ...more }))

    it('says who goes through it, or who goes on after it', () => {
      expect(around(apart('FR', 1, 2))[0]).toBe(
        'In France, 35% go from “Opened checkout” to “Payment refused”, against 10% of the others'
      )
      expect(around(apart('FR', 2, 3))[0]).toBe(
        'In France, 4% go from “Payment refused” to “Paid”, against 73% of the others'
      )
    })

    it('and how many go on after it when no group is far from the others', () => {
      expect(around()).toEqual([
        'Country makes no clear difference',
        'After “Payment refused”, 25% go on to “Paid”. 700 of 1,000 go all the way, 70%.',
      ])
    })
  })

  it('is about the group that is looked at', () => {
    expect(says(answer(apart('FR', 2, 3)), 'ES')[0]).toBe(
      'In Spain, 40% go all the way, against 10% of the others'
    )
    const { apart: found } = answer(apart('FR', 2, 3))
    const both = { apart: [...found, { group: 'ES', from_step: 1, to_step: 2 }] }
    expect(says(answer(both), 'ES')[0]).toMatch(/^In Spain, 80% go from “Signed up”/)
  })

  it('says that a group is not far from the others', () => {
    expect(says(answer(), 'ES')).toEqual([
      'In Spain, 40% go all the way, against 10% of the others',
      'That is 240 of 600 people. It is not a clear difference.',
    ])
    const { apart: found } = answer(apart('FR', 2, 3))
    expect(says(answer({ apart: found }), 'FR')[1]).not.toMatch(/clear difference/)
  })

  it('has nothing to add when they go as far', () => {
    const groups = [SPAIN, { value: 'FR', users: [400, 200, 160] }]
    expect(says(answer({ groups }), 'FR')).toEqual([
      'In France, 40% go all the way, like the others',
      'That is 160 of 400 people.',
    ])
  })

  it('is about everybody when this group is not there', () => {
    expect(groupsOf(answer(), 'IT').chosen).toBeUndefined()
    expect(says(answer(), 'IT')[0]).toBe('Country makes no clear difference')
  })

  it.each([
    [[400, 0, 0], 'In France, 0% go all the way, against 40% of the others'],
    [[400, 400, 400], 'In France, 100% go all the way, against 40% of the others'],
    [[400, 200, 160], 'In France, 40% go all the way, like the others'],
  ])('says how far it goes, whatever it is: %j', (users, title) => {
    const groups = [SPAIN, { value: 'FR', users }]
    expect(says(answer({ groups }), 'FR')[0]).toBe(title)
  })

  it('counts one person as one', () => {
    const groups = [SPAIN, { value: 'FR', users: [400, 200, 1] }]
    expect(says(answer({ groups, ...apart('FR', 2, 3) }))[1]).toBe(
      '1 of 400 goes all the way, under 1%, against 40% of the others.'
    )
  })

  it.each([
    ['FR', 'Everybody starts in France'],
    [null, 'Nobody starts with a known country'],
  ])('says when there is a single group: %s', (value, title) => {
    const groups = [{ value, users: [1000, 680, 280] }]
    expect(says(answer({ groups }))).toEqual([title, '280 of 1,000 go all the way, 28%.'])
  })

  it('names those who have no value, and can look at them', () => {
    const groups = [SPAIN, { value: null, users: [400, 200, 40] }]
    const found = groupsOf(answer({ groups }), '')
    expect(found.chosen).toMatchObject({ name: 'no country', value: null })
    expect(found.title).toMatch(/^With no known country, 10% go all the way/)
  })

  it('knows which group its sentence is about', () => {
    expect(groupsOf(answer(apart('FR', 2, 3)), null).mark).toBe('France')
    expect(groupsOf(answer(), null).mark).toBeUndefined()
  })
})
