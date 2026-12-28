import { describe, expect, it } from 'vitest'
import type { Stitch } from '@/types'
import {
  daysIn,
  openThread,
  peopleOf,
  readPeople,
  saidPeople,
  daysWith,
  sewOn,
  writePeople,
  type Followed,
} from '../people'

const day = (text: string) => new Date(`2026-${text}T00:00`)
const properties = [{ name: 'country', label: 'country', category: 'geography' }]
const about = { properties, analyses: [], now: new Date(2026, 11, 26, 15) }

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

  it('takes the only event of the page as a stitch, not as a condition', () => {
    const page = { ...ALL, filters: { event_name: '/demo', country: 'FR' } }
    const filters = { country: 'FR' }
    expect(sewOn(page, [november])).toEqual({ ...ALL, filters, thread: [november, demo] })
    expect(sewOn(page, [demo])).toEqual({ ...ALL, filters, thread: [demo] })
    // A value of the figure is the one of this event, and not of any other.
    const there: Stitch = { ...iceland, event: '/demo' }
    expect(sewOn(page, [november, iceland])).toEqual({
      ...ALL,
      filters,
      thread: [november, demo, there],
    })
    const often: Stitch[] = [{ days: 7 }, { days: 30, not: true }, { ...november, not: true }]
    expect(sewOn(page, often).thread).toEqual([
      demo,
      ...often.map((stitch) => ({ ...stitch, event: '/demo' })),
    ])
    expect(sewOn(page, [{ returned: true, not: true }]).thread).toEqual([
      demo,
      { days: 2, event: '/demo', not: true },
    ])
    const several = { ...ALL, filters: { event_name: '/demo|/home' } }
    expect(sewOn(several, [november])).toEqual({ ...several, thread: [november] })
  })

  it('gives the only event of the page to what an analysis counted, to count the same', () => {
    const page = { ...ALL, filters: { event_name: '/demo' } }
    const born: Stitch = { analysis: 'lifecycle', count: 'New', row: '2026-10-01', unit: 'month' }
    const counted = { ...born, filters: { event_name: '/demo' } }
    expect(sewOn(page, [born]).thread).toEqual([counted])
    expect(sewOn(page, [born, november]).thread).toEqual([counted, november, demo])
  })

  it('counts everybody who did an event, and not only those who did it after the others', () => {
    const trends: Stitch = { did: '/trends' }
    const people = writePeople(peopleOf(ALL, [demo]))
    expect(sewOn({ ...ALL, people }, [trends])).toEqual({ ...ALL, people, thread: [trends] })
    // A period starts again from its first day.
    expect(sewOn({ ...ALL, people }, [november, trends])).toEqual({
      ...ALL,
      thread: [demo, november, trends],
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

describe('the days of a point', () => {
  it('are those of its unit that the page has', () => {
    expect(daysIn('2026-11-01', 'month', AUTUMN.range)).toEqual(november)
    expect(daysIn('2026-09-01', 'month', AUTUMN.range)).toEqual({
      from: '2026-09-14',
      to: '2026-09-30',
    })
    expect(daysIn('2026-12-07', 'week', AUTUMN.range)).toEqual({
      from: '2026-12-07',
      to: '2026-12-13',
    })
    expect(daysIn('2026-11-01', 'month', ALL.range)).toEqual(november)
  })
})

describe('the days of a thread', () => {
  const now = new Date(2026, 11, 26, 15)

  it('are those of the page, and those that it needs', () => {
    expect(daysWith(AUTUMN.range, '2026-10-05', '2026-10-11', now)).toEqual(AUTUMN.range)
    expect(daysWith(AUTUMN.range, '2026-09-07', '2026-12-20', now)).toEqual({
      from: day('09-07'),
      to: day('12-20'),
    })
  })

  it('stop today, and stay at any time when the page has no days', () => {
    expect(daysWith(AUTUMN.range, '2026-12-21', '2026-12-27', now).to).toEqual(day('12-26'))
    expect(daysWith(ALL.range, '2026-12-21', '2026-12-27', now)).toEqual(ALL.range)
  })
})

describe('the words for these people', () => {
  const said = (...people: Followed[]) => saidPeople(people, ALL.range, about)

  it('say everything they did', () => {
    expect(said({ thread: [iceland] })).toBe('were in Iceland')
    expect(said({ thread: [demo, iceland] })).toBe('saw /demo and were in Iceland')
    const there: Stitch = { ...iceland, event: '/demo' }
    expect(said({ thread: [demo, there] })).toBe('saw /demo in Iceland')
    // Seven days, one of them in November: "seven days in November" would be something else.
    const often: Stitch = { days: 7, event: '/demo' }
    const then: Stitch = { ...november, event: '/demo' }
    expect(said({ thread: [often, then] })).toBe(
      'saw /demo on 7 days or more and saw it in November'
    )
    expect(said({ thread: [demo, { ...then, not: true }] })).toBe(
      'saw /demo and did not see it in November'
    )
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
    const long = { did: `/a/very/long/address/${'x'.repeat(50)}` }
    expect(said({ thread: [demo, long, long, iceland] })).toBe('saw /demo … and were in Iceland')
    expect(said({ thread: [demo, long] })).toBe(`saw /demo and then saw ${long.did}`)
  })

  it('go from one thread to the next, which says nothing of their order', () => {
    expect(said({ thread: [demo] }, { thread: [iceland] })).toBe(
      'saw /demo, and who were in Iceland'
    )
  })
})
