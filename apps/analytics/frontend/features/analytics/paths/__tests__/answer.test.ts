import { describe, expect, it } from 'vitest'
import { listOf, waysOf, type Way } from '../answer'
import { readQuestion } from '../question'

const way = (steps: string, people: number, times = people): Way => ({
  steps: steps.split(' > '),
  people,
  times,
  seconds: null,
})
const about = (address: string) => readQuestion(new URLSearchParams(address))

describe('waysOf', () => {
  it('reads what the server says, the most people first', () => {
    const row = { path_length: 2, percentage_of_total: 0 }
    const ways = waysOf([
      {
        ...row,
        path: 'Signed up -> Left',
        occurrence_count: 9,
        unique_users: 2,
        avg_time_to_complete: null,
      },
      {
        ...row,
        path: 'Signed up -> Paid',
        occurrence_count: 4,
        unique_users: 3,
        avg_time_to_complete: '61.5' as unknown as number, // PostgreSQL
      },
    ])
    expect(ways).toEqual([
      { steps: ['Signed up', 'Paid'], people: 3, times: 4, seconds: 61.5 },
      { steps: ['Signed up', 'Left'], people: 2, times: 9, seconds: null },
    ])
  })
})

/** Over the year. Only tasks are added more than once. */
const EVENTS = [
  { name: 'Signed up', events: 1000, people: 1000 },
  { name: 'Created project', events: 780, people: 780 },
  { name: 'Added task', events: 9000, people: 700 },
  { name: 'Invited teammate', events: 240, people: 240 },
  { name: 'Upgraded plan', events: 160, people: 160 },
]
const UPGRADE = about('start=Signed+up&end=Upgraded+plan')
const WAYS = [
  way('Signed up > Created project > Invited teammate > Upgraded plan', 73),
  way('Signed up > Created project > Added task > Invited teammate > Upgraded plan', 56),
  way('Signed up > Created project > Added task > Upgraded plan', 2),
]

describe('listOf', () => {
  it('names the step that sets these ways apart: common here, and nowhere else', () => {
    expect(listOf(WAYS, UPGRADE, EVENTS)).toEqual({
      common: 'Invited teammate',
      title: '129 of 131 people go through “Invited teammate”',
      detail:
        '3 ways lead from “Signed up” to “Upgraded plan” in 5 steps or fewer, counting every event. The first one is taken by 73 people.',
    })
  })

  it('says when most people go straight', () => {
    const ways = [
      way('Signed up > Upgraded plan', 90),
      way('Signed up > Added task > Upgraded plan', 30),
    ]
    expect(listOf(ways, UPGRADE, EVENTS)).toMatchObject({
      common: null,
      title: '90 of 120 people go straight from one to the other',
    })
  })

  it('names no step when every way has its own', () => {
    const ways = [
      way('Signed up > Created project > Upgraded plan', 40),
      way('Signed up > Added task > Upgraded plan', 35),
      way('Signed up > Invited teammate > Upgraded plan', 25),
    ]
    expect(listOf(ways, UPGRADE, EVENTS)).toMatchObject({
      common: null,
      title: '100 people, 3 different ways',
    })
  })

  it('counts times, not people, when they can come back', () => {
    const ways = [
      way('Signed up > Created project > Added task', 60, 75),
      way('Signed up > Invited teammate > Added task', 20, 25),
    ]
    expect(listOf(ways, about('start=Signed+up&end=Added+task'), EVENTS)).toMatchObject({
      common: 'Created project',
      title: 'People go through “Created project” 75% of the time',
    })
  })

  it('says what it counts when there may be more ways', () => {
    const question = about('start=Signed+up&end=Upgraded+plan&top=3')
    expect(listOf(WAYS, question, EVENTS)).toMatchObject({
      title: 'People go through “Invited teammate” 98% of the time',
      detail:
        'This counts the 3 most common ways from “Signed up” to “Upgraded plan” in 5 steps or fewer, counting every event. The first one is taken by 73 people.',
    })
  })

  it('has no quotes around the address of a page', () => {
    const ways = [way('/demo > /pricing > signup', 40), way('/demo > /pricing > /docs > signup', 9)]
    const question = about('start=/demo&end=signup')
    expect(listOf(ways, question, [{ name: '/pricing', events: 50, people: 50 }])).toMatchObject({
      title: '49 of 49 people go through /pricing',
      detail: expect.stringMatching(/^2 ways lead from \/demo to “signup” in/),
    })
  })

  it('speaks of one way, and of one person', () => {
    expect(listOf([way('Signed up > Added task > Upgraded plan', 1)], UPGRADE, EVENTS)).toEqual({
      common: 'Added task',
      title: '1 of 1 person goes through “Added task”',
      detail:
        'One way leads from “Signed up” to “Upgraded plan” in 5 steps or fewer, counting every event. It is taken by 1 person.',
    })
  })

  it('says when nobody gets there', () => {
    expect(listOf([], UPGRADE, EVENTS)).toEqual({
      common: null,
      title: 'Nobody goes from one to the other in 5 steps',
      detail: 'Allow more steps, or a longer period.',
    })
  })
})
