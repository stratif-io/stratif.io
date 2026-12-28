import { describe, expect, it } from 'vitest'
import type { Way } from '../answer'
import { readQuestion } from '../question'
import { treeOf } from '../tree'

const way = (steps: string, people: number, times = people): Way => ({
  steps: steps.split(' > '),
  people,
  times,
  seconds: null,
})
const about = (address: string) => readQuestion(new URLSearchParams(address))

describe('treeOf', () => {
  const AFTER = [
    way('Signed up > Created project', 50),
    way('Signed up > Viewed template', 30),
    way('Signed up > Viewed template > Created project', 25),
    way('Signed up > Created project > Added task', 20),
    way('Signed up > Created project > Invited teammate', 15),
    way('Signed up > Closed account', 1),
  ]
  const EVERYBODY = { events: 100, people: 100 }
  const leaf = (name: string, count: number) => ({ name, count, next: [] })
  const stop = (name: string, count: number) => ({ name, count, next: [], kind: 'stop' })

  it('splits people by what they do next', () => {
    expect(treeOf(AFTER, about('start=Signed+up&max=3'), EVERYBODY)).toEqual({
      title: 'After “Signed up”, 50% go to “Created project”',
      detail: '100 people did “Signed up”. 19 of them did nothing more in this period.',
      root: {
        name: 'Signed up',
        count: 100,
        next: [
          {
            name: 'Created project',
            count: 50,
            next: [leaf('Added task', 20), leaf('Invited teammate', 15), stop('Nothing more', 15)],
          },
          {
            name: 'Viewed template',
            count: 30,
            next: [leaf('Created project', 25), stop('Nothing more', 5)],
          },
          leaf('Other events', 1),
          stop('Nothing more', 19),
        ],
      },
    })
  })

  it('goes back in time when only the end is known', () => {
    const ways = [
      way('Viewed pricing > Upgraded plan', 60),
      way('Invited teammate > Upgraded plan', 30),
      way('Added task > Viewed pricing > Upgraded plan', 60),
    ]
    expect(treeOf(ways, about('end=Upgraded+plan&max=3'), EVERYBODY)).toEqual({
      title: 'Before “Upgraded plan”, 60% come from “Viewed pricing”',
      detail: '100 people did “Upgraded plan”. 10 of them did nothing before it in this period.',
      root: {
        name: 'Upgraded plan',
        count: 100,
        next: [
          { name: 'Viewed pricing', count: 60, next: [leaf('Added task', 60)] },
          { name: 'Invited teammate', count: 30, next: [stop('Nothing before', 30)] },
          stop('Nothing before', 10),
        ],
      },
    })
  })

  it('counts times when people do it again and again: they go more than one way', () => {
    const ways = [
      way('Added task > Completed task', 9, 60),
      way('Added task > Left comment', 8, 35),
    ]
    expect(
      treeOf(ways, about('start=Added+task&max=2'), { events: 100, people: 10 })
    ).toMatchObject({
      title: 'After “Added task”, people go to “Completed task” 60% of the time',
      detail:
        '10 people did “Added task”, 100 times. 5 times, they did nothing more in this period.',
      root: { count: 100, next: [{ count: 60 }, { count: 35 }, { count: 5 }] },
    })
  })

  it.each([
    ['Added task', 'start', 'After “Added task”, people do it again 60% of the time'],
    ['Added task', 'end', 'Before “Added task”, people had already done it 60% of the time'],
    ['/demo', 'start', 'After /demo, people see it again 60% of the time'],
    ['/demo', 'end', 'Before /demo, people had already seen it 60% of the time'],
  ])('says it when people do the same thing twice: %s, %s', (event, side, title) => {
    const ways = [way(`${event} > ${event}`, 9, 60)]
    const question = about(`${new URLSearchParams({ [side]: event, max: '2' })}`)
    expect(treeOf(ways, question, { events: 100, people: 10 }).title).toBe(title)
  })

  it('knows that a page is seen, not done', () => {
    const ways = [way('/demo > /pricing', 60)]
    expect(treeOf(ways, about('start=/demo&max=2'), EVERYBODY)).toMatchObject({
      title: 'After /demo, 60% go to /pricing',
      detail: '100 people saw /demo. 40 of them did nothing more in this period.',
    })
  })

  it('does not say that people stopped when there may be ways it has not seen', () => {
    const { root, detail } = treeOf(AFTER, about('start=Signed+up&max=3&top=6'), EVERYBODY)
    expect(root.next.map(({ name, count }) => `${name} ${count}`)).toEqual([
      'Created project 50',
      'Viewed template 30',
      'The rest 20',
    ])
    expect(detail).toBe(
      '100 people did “Signed up”. At most 19 of them did nothing more in this period.'
    )
  })

  it('goes no further once no next step stands out', () => {
    const rare = Array.from({ length: 20 }, (_, i) =>
      way(`Signed up > Created project > Event ${i}`, 1)
    )
    const ways = [way('Signed up > Created project', 50), ...rare]
    const after = (address: string) => treeOf(ways, about(address), EVERYBODY).root.next[0].next
    expect([after('start=Signed+up&max=4'), after('start=Signed+up&max=4&top=21')]).toEqual([
      [stop('Nothing more', 30)],
      [],
    ])
  })

  it('counts at least those who go on when a way of its own was cut off', () => {
    const ways = [way('Signed up > Created project > Added task', 40)]
    const { root } = treeOf(ways, about('start=Signed+up&max=3&top=1'), EVERYBODY)
    expect(root.next[0]).toEqual({
      name: 'Created project',
      count: 40,
      next: [leaf('Added task', 40)],
    })
  })

  it('says how long it waits for the next step', () => {
    const limits = 'start=Signed+up&max=3&maxTime=30&timeUnit=minutes&groupBy=session_id'
    expect(treeOf(AFTER, about(limits), EVERYBODY).detail).toBe(
      '100 people did “Signed up”. 19 of them did nothing more in the same visit, within 30 minutes.'
    )
  })

  it('says when it is the last thing people do, or the first', () => {
    const titles = ['start=Left', 'end=Left'].map(
      (address) => treeOf([], about(address), EVERYBODY).title
    )
    expect(titles).toEqual([
      'Nobody does anything after “Left”',
      'Nobody does anything before “Left”',
    ])
  })

  it('names no event when none stands out', () => {
    const ways = Array.from({ length: 60 }, (_, i) => way(`Signed up > Event ${i}`, 1))
    expect(treeOf(ways, about('start=Signed+up'), EVERYBODY).title).toBe(
      'After “Signed up”, people go many different ways'
    )
  })
})
