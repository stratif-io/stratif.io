import { describe, expect, it } from 'vitest'
import type { Stitch } from '@/types'
import {
  openThread,
  peopleOf,
  readPeople,
  saidPeople,
  sewOn,
  writePeople,
  type Followed,
} from '../people'

const day = (text: string) => new Date(`2026-${text}T00:00`)
const properties = [{ name: 'country', label: 'country', category: 'geography' }]
const about = { properties, now: new Date(2026, 11, 26, 15) }

const demo: Stitch = { did: '/demo' }
const iceland: Stitch = { is: 'country', value: 'IS' }
const november: Stitch = { from: '2026-11-01', to: '2026-11-30' }
const stopped: Stitch = { stopped: true }

const ALL = { range: { from: null, to: null }, filters: {}, people: null }
const AUTUMN = { ...ALL, range: { from: day('09-14'), to: day('12-13') } }

describe('the people of a line', () => {
  it('have its days, its conditions and its thread', () => {
    expect(peopleOf({ ...AUTUMN, filters: { plan: 'Pro', city: null } }, [demo])).toEqual([
      { from: '2026-09-14', to: '2026-12-13', filters: { plan: 'Pro' }, thread: [demo] },
    ])
    expect(peopleOf(ALL, [demo])).toEqual([{ thread: [demo] }])
  })

  it('are among those that the page is already about', () => {
    const people = writePeople([{ thread: [iceland] }])
    expect(peopleOf({ ...ALL, people }, [demo])).toEqual([
      { thread: [iceland] },
      { thread: [demo] },
    ])
  })

  it('are everybody when nothing has been sewn', () => {
    expect(peopleOf(ALL, [])).toEqual([])
  })
})

describe('the address', () => {
  it('holds them', () => {
    const people: Followed[] = [{ from: '2026-09-14', to: '2026-12-13', thread: [demo] }]
    expect(readPeople(writePeople(people))).toEqual(people)
    expect(writePeople([])).toBeNull()
  })

  it.each([null, '', 'x', '{}', '[1]'])('is about everybody when it says %j', (text) => {
    expect(readPeople(text)).toEqual([])
  })
})

describe('a thread that starts on another page', () => {
  it('starts with everybody', () => {
    expect(sewOn(ALL, [demo])).toEqual({ ...ALL, thread: [demo] })
  })

  it('goes on with the one of these people, when it has the same days and conditions', () => {
    const page = { ...AUTUMN, filters: { country: 'FR' } }
    const people = writePeople(peopleOf(page, [demo]))
    expect(sewOn({ ...page, people }, [november])).toEqual({ ...page, thread: [demo, november] })
  })

  it('stays among these people when the page has other days', () => {
    const people = writePeople(peopleOf(ALL, [demo]))
    expect(sewOn({ ...AUTUMN, people }, [november])).toEqual({
      ...AUTUMN,
      people,
      thread: [november],
    })
  })

  it('opens where these people come from', () => {
    const people = writePeople([
      { thread: [iceland] },
      { from: '2026-09-14', to: '2026-12-13', filters: { plan: 'Pro' }, thread: [demo] },
    ])
    expect(openThread({ ...ALL, people })).toEqual({
      range: AUTUMN.range,
      filters: { plan: 'Pro' },
      people: writePeople([{ thread: [iceland] }]),
      thread: [demo],
    })
    expect(openThread(ALL)).toBeNull()
  })
})

describe('the words for these people', () => {
  const said = (...people: Followed[]) => saidPeople(people, ALL.range, about)

  it('say everything they did', () => {
    expect(said({ thread: [iceland] })).toBe('were in Iceland')
    expect(said({ thread: [demo, iceland] })).toBe('saw /demo and were in Iceland')
    expect(said({ thread: [november, demo, stopped] })).toBe(
      'came in November, saw /demo and stopped there'
    )
  })

  it('say when, if the thread had its own days', () => {
    expect(said({ from: '2026-10-01', to: '2026-10-31', thread: [demo] })).toBe(
      'saw /demo in October'
    )
    expect(said({ from: '2026-10-01', to: '2026-12-13', thread: [demo] })).toBe(
      'saw /demo between Oct 1 and Dec 13'
    )
  })

  it('say nothing of the days when they are those of the page', () => {
    const people = peopleOf(AUTUMN, [demo])
    expect(saidPeople(people, AUTUMN.range, about)).toBe('saw /demo')
    expect(saidPeople(people, ALL.range, about)).toBe('saw /demo between Sep 14 and Dec 13')
    expect(saidPeople(peopleOf(ALL, [demo]), AUTUMN.range, about)).toBe('saw /demo at any time')
  })

  it('stay short: the first and the last ones', () => {
    const long: Stitch = { did: `/a/very/long/address/${'x'.repeat(50)}` }
    expect(said({ thread: [demo, long, long, iceland] })).toBe('saw /demo … and were in Iceland')
  })

  it('go from one thread to the next, which says nothing of their order', () => {
    expect(said({ thread: [demo] }, { thread: [iceland] })).toBe(
      'saw /demo, and who were in Iceland'
    )
  })
})
