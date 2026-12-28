import { describe, expect, it } from 'vitest'
import type { Stitch, ThreadLine, ThreadLook, ThreadRow } from '@/types'
import {
  countAfter,
  finding,
  idOf,
  lookOf,
  noteOf,
  opposite,
  readThread,
  restName,
  rowName,
  saidLine,
  title,
  writeThread,
} from '../thread'

const properties = [
  { name: 'country', label: 'country', category: 'geography' },
  { name: 'os', label: 'OS', category: 'device' },
  { name: 'device', label: 'device', category: 'device' },
  { name: 'referrer', label: 'referrer', category: 'marketing' },
  { name: 'plan', label: 'plan', category: 'other' },
]
const about = { properties, analyses: [], now: new Date(2026, 11, 26, 15) }

const demo: Stitch = { did: 'demo.example.com/dashboard' }
const trends: Stitch = { did: 'demo.example.com/trends' }
const may: Stitch = { from: '2026-05-01', to: '2026-05-31' }
const iceland: Stitch = { is: 'country', value: 'IS' }
const stopped: Stitch = { stopped: true }
const returned: Stitch = { returned: true }
const without = <T extends Stitch>(stitch: T): Stitch => ({ ...stitch, not: true })

describe('the sentence under each number', () => {
  const said = (...thread: Stitch[]) => saidLine(thread, 40, about)

  it('starts with everybody', () => {
    expect(said()).toBe('people came')
    expect(saidLine([], 1, about)).toBe('person came')
  })

  it.each([
    [demo, 'of them saw demo.example.com/dashboard'],
    [without(demo), 'of them did not see demo.example.com/dashboard'],
    [{ did: 'signup' }, 'of them did “signup”'],
    [without({ did: 'signup' }), 'of them did not do “signup”'],
    [iceland, 'of them were in Iceland'],
    [without(iceland), 'of them were not in Iceland'],
    [{ is: 'country', value: 'US' }, 'of them were in the United States'],
    [{ is: 'country', value: null }, 'of them have no known country'],
    [{ is: 'os', value: 'Linux' }, 'of them were on Linux'],
    [{ is: 'referrer', value: 'github.com' }, 'of them came from github.com'],
    [without({ is: 'referrer', value: 'github.com' }), 'of them did not come from github.com'],
    [{ is: 'referrer', value: null }, 'of them came directly or from an unknown referrer'],
    [without({ is: 'referrer', value: null }), 'of them came from a known referrer'],
    [{ is: 'device', value: 'laptop' }, 'of them were on a laptop'],
    [{ is: 'device', value: 'mobile' }, 'of them were on mobile'],
    [{ is: 'plan', value: 'Team' }, 'of them had plan Team'],
    [{ is: 'is_trial', value: 'true' }, 'of them had “is trial” true'],
    [without({ is: 'plan', value: 'Team' }), 'of them did not have plan Team'],
    [may, 'of them came in May'],
    [without(may), 'of them did not come in May'],
    [returned, 'of them came back on another day'],
    [without(returned), 'of them came on a single day'],
    [{ days: 7 }, 'of them came on 7 days or more'],
    [without({ days: 7 }), 'of them came on 6 days or less'],
    [{ once: true }, 'of them did a single thing'],
    [without({ once: true }), 'of them did more than one thing'],
  ] satisfies [Stitch, string][])('says %j', (stitch, words) => {
    expect(said(stitch)).toBe(words)
  })

  it.each([
    [iceland, 'of them did it in Iceland'],
    [without(iceland), 'of them did not do it in Iceland'],
    [{ is: 'os', value: 'Linux' }, 'of them did it on Linux'],
    [{ is: 'referrer', value: 'github.com' }, 'of them did it from github.com'],
    [{ is: 'referrer', value: null }, 'of them did it directly or from an unknown referrer'],
    [{ is: 'plan', value: 'Team' }, 'of them did it with plan Team'],
    [{ is: 'plan', value: null }, 'of them did it with no known plan'],
    [{ days: 7 }, 'of them did it on 7 days or more'],
    [without({ days: 30 }), 'of them did it on 29 days or less'],
    [without({ days: 2 }), 'of them did it on a single day'],
    [without(may), 'of them did not do it in May'],
  ] satisfies [Stitch, string][])('says what an event had: %j', (stitch, words) => {
    expect(said({ did: 'signup' }, { ...stitch, event: 'signup' } as Stitch)).toBe(words)
  })

  it('names the event when the line above does not', () => {
    const there: Stitch = { ...iceland, event: 'signup' }
    expect(said(demo, there)).toBe('of them did “signup” in Iceland')
    expect(said({ did: '/home' }, { ...there, event: '/home' })).toBe('of them saw it in Iceland')
    const often: Stitch = { days: 7, event: 'signup' }
    expect(said(often)).toBe('of them did “signup” on 7 days or more')
    expect(said(often, { ...may, not: true, event: 'signup' })).toBe('of them did not do it in May')
    expect(title([{ did: 'signup' }, there, stopped], [90, 40, 9, 3], about)).toBe(
      '3 of the 9 people who did “signup” in Iceland stopped there'
    )
  })

  it.each([
    [iceland, 'of them did it in Iceland the first time'],
    [without(iceland), 'of them did not do it in Iceland the first time'],
    [{ is: 'country', value: null }, 'of them did it with no known country the first time'],
  ] satisfies [Stitch, string][])('says how the last step was: %j', (stitch, words) => {
    expect(said({ did: 'signup' }, { ...stitch, step: true } as Stitch)).toBe(words)
  })

  it('names a step and how it was in one go', () => {
    const there: Stitch = { ...iceland, step: true }
    expect(said(demo, there)).toBe('of them saw it in Iceland the first time')
    expect(title([{ did: 'signup' }, there, demo], [90, 40, 9, 3], about)).toBe(
      '3 of the 9 people who did “signup” in Iceland the first time then saw demo.example.com/dashboard'
    )
    // An address can say anything: the server refuses it, and the page still has words.
    expect(said(there)).toMatch(/in Iceland the first time$/)
  })

  it('says what came before something else', () => {
    const refused: Stitch = { did: 'refused', before: 'paid' }
    expect(said(demo, refused)).toBe('of them then did “refused” before any “paid”')
    expect(said(demo, without(refused))).toBe('of them did not do “refused” before “paid”')
    const again: Stitch = { did: 'signup', before: 'paid' }
    expect(said({ did: 'signup' }, again)).toBe('of them then did it again before any “paid”')
    expect(said({ did: 'signup' }, without(again))).toBe(
      'of them did not do it again before “paid”'
    )
  })

  it('says what comes after', () => {
    expect(said(demo, trends)).toBe('of them then saw demo.example.com/trends')
    expect(said(demo, without(trends))).toBe(
      'of them did not see demo.example.com/trends afterwards'
    )
    expect(said(demo, stopped)).toBe('of them stopped there')
    expect(said(demo, without(stopped))).toBe('of them went on')
  })

  it('says when it is the same event again', () => {
    const signup: Stitch = { did: 'signup' }
    expect(said(signup, signup)).toBe('of them then did it again')
    expect(said(signup, without(signup))).toBe('of them did not do it again')
    expect(said(signup, demo, signup)).toBe('of them then did “signup” again')
    expect(said(signup, may, signup)).toBe('of them did “signup”')
  })

  it('is about one person when there is only one', () => {
    expect(saidLine([iceland], 1, about)).toBe('of them was in Iceland')
  })

  it.each([
    [{ from: '2025-05-01', to: '2025-05-31' }, 'in May 2025'],
    [{ from: '2026-12-01', to: '2026-12-26' }, 'in December'], // today
    [{ from: '2026-12-01', to: '2026-12-20' }, 'between Dec 1 and Dec 20'],
    [{ from: '2026-04-21', to: '2026-04-21' }, 'on Apr 21'],
  ])('names the days of %j', (stitch, words) => {
    expect(said(stitch)).toBe(`of them came ${words}`)
  })
})

describe('when the days are over', () => {
  const past = { ...about, until: new Date(2026, 10, 30, 23, 59) }

  it('says until when what came next has been looked at', () => {
    const said = (...thread: Stitch[]) => saidLine(thread, 40, past)
    expect(said(demo, without(trends))).toBe(
      'of them did not see demo.example.com/trends by Nov 30'
    )
    expect(said(demo, stopped)).toBe('of them did nothing else by Nov 30')
    expect(said(demo, without(demo))).toBe('of them did not see it again by Nov 30')
    expect(said(returned)).toBe('of them came back on another day by Nov 30')
    expect(said(without(returned))).toBe('of them did not come back by Nov 30')
    expect(said(demo, trends)).toBe('of them then saw demo.example.com/trends')
  })

  it('looks at the days of the thread, which can be over before those of the page', () => {
    expect(saidLine([may, demo, stopped], 40, past)).toBe('of them did nothing else by May 31')
    expect(saidLine([may, returned], 40, about)).toBe('of them came back on another day by May 31')
    const december: Stitch = { from: '2026-12-01', to: '2026-12-26' } // until today
    expect(saidLine([december, returned], 40, about)).toBe('of them came back on another day')
  })

  it('says it in the title too', () => {
    expect(title([demo, without(trends)], [900, 359, 227], past)).toBe(
      '227 of the 359 people who saw demo.example.com/dashboard did not see demo.example.com/trends by Nov 30'
    )
  })
})

describe('the sentence of the page', () => {
  it('starts with how many of them came back', () => {
    const look = (...rows: [Stitch, number][]): ThreadLook => ({
      kind: 'returned',
      values: rows.length,
      first: false,
      rows: rows.map(([stitch, people]) => ({ stitch, people, others: null, stands_out: false })),
    })
    const start = (...looks: ThreadLook[]) => title([], [3000], about, looks)
    expect(start()).toBe('3,000 people came')
    expect(start(look([without(returned), 1800], [returned, 1200]))).toBe(
      '3,000 people came, and 1,200 of them came back on another day'
    )
    expect(start(look([without(returned), 3000]))).toBe(
      '3,000 people came, and none of them came back on another day'
    )
  })

  it('says how the last two numbers go together', () => {
    expect(title([], [3000], about)).toBe('3,000 people came')
    expect(title([may], [3000, 500], about)).toBe('500 of the 3,000 people came in May')
    expect(title([may, iceland], [3000, 500, 350], about)).toBe(
      '350 of the 500 people who came in May were in Iceland'
    )
    expect(title([demo, without(trends), stopped], [3000, 2000, 900, 300], about)).toBe(
      '300 of the 900 people who saw demo.example.com/dashboard and did not see demo.example.com/trends afterwards stopped there'
    )
  })

  it('names all that these people did: many others came in May', () => {
    expect(title([iceland, without(returned), may], [3000, 900, 400, 80], about)).toBe(
      '80 of the 400 people who were in Iceland and came on a single day came in May'
    )
    const thread: Stitch[] = [
      { did: 'signup' },
      { ...iceland, event: 'signup' },
      without(demo),
      returned,
    ]
    expect(title(thread, [90, 40, 9, 3], about)).toBe(
      '3 of the 9 people who did “signup” in Iceland and did not see demo.example.com/dashboard afterwards came back on another day'
    )
  })

  it('stays short when they did a lot', () => {
    expect(title([may, demo, trends, returned, iceland], [900, 80, 30, 9, 3], about)).toBe(
      '3 of the 9 people who came in May … and came back on another day were in Iceland'
    )
  })

  it('says what comes after, too', () => {
    expect(title([demo, trends], [3000, 2000, 1100], about)).toBe(
      '1,100 of the 2,000 people who saw demo.example.com/dashboard then saw demo.example.com/trends'
    )
  })

  it('knows how to say one, and nobody', () => {
    expect(title([may, iceland], [3000, 500, 1], about)).toBe(
      '1 of the 500 people who came in May was in Iceland'
    )
    expect(title([may], [3000, 0], about)).toBe('None of the 3,000 people came in May')
  })

  it('does not count twice a person who is alone', () => {
    const thread: Stitch[] = [{ did: 'signup' }, iceland]
    expect(title(thread, [3000, 1, 1], about)).toBe(
      'The only person who did “signup” was in Iceland'
    )
    expect(title(thread, [3000, 1, 0], about)).toBe(
      'The only person who did “signup” was not in Iceland'
    )
  })
})

describe('what a line has found', () => {
  const line = (given: Partial<ThreadLine>): ThreadLine => ({
    people: 100,
    others: 200,
    split: null,
    looks: [],
    sql: '',
    ...given,
  })
  const row = (stitch: Stitch, people: number, others: number | null = null): ThreadRow => ({
    stitch,
    people,
    others,
    stands_out: false,
  })
  const loud = (one: ThreadRow): ThreadRow => ({ ...one, stands_out: true })
  const country = (...rows: ThreadRow[]): ThreadLook => ({
    kind: 'property',
    property: 'country',
    values: rows.length,
    first: true,
    rows,
  })
  const at = (stitch: Stitch) => ({ is: 'country', value: null, ...stitch }) as Stitch

  it('compares with the others when something sets these people apart', () => {
    const look = country(row(at({ is: 'country', value: 'US' }), 30, 60), loud(row(iceland, 60, 8)))
    expect(finding(look, line({ split: may }), about)).toBe(
      '60% were in Iceland, against 4% in the other months'
    )
    expect(finding(look, line({ split: demo }), about, [demo])).toBe(
      '60% were in Iceland, against 4% of the 200 others'
    )
  })

  it('names the others when they are not those that the last choice left out', () => {
    const look = country(loud(row(iceland, 60, 8)))
    const said = (split: Stitch, ...thread: Stitch[]) =>
      finding(look, line({ split }), about, thread)
    expect(said(demo, demo, without({ is: 'os', value: 'Linux' }))).toBe(
      '60% were in Iceland, against 4% of the 200 who did not see demo.example.com/dashboard'
    )
    expect(said(trends, demo, trends, without({ is: 'os', value: 'Linux' }))).toBe(
      '60% were in Iceland, against 4% of the 200 who did not see demo.example.com/trends afterwards'
    )
  })

  it('says what is the most common when nothing does', () => {
    const look = country(row({ is: 'country', value: 'US' }, 30), row(iceland, 25))
    expect(finding(look, line({}), about)).toBe(
      '30% were in the United States, more than in any other country'
    )
  })

  it('compares with the others, too, when they are the same', () => {
    const look = country(row({ is: 'country', value: 'US' }, 59, 126), row(iceland, 25, 50))
    expect(finding(look, line({ split: demo }), about, [demo])).toBe(
      '59% were in the United States, against 63% of the 200 others'
    )
    expect(finding(look, line({ split: demo }), about, [demo], iceland)).toBe('')
  })

  it('says that there is none among the others', () => {
    const look = country(loud(row(iceland, 60, 0)))
    expect(finding(look, line({ split: demo }), about, [demo])).toBe(
      '60% were in Iceland, against none of the 200 others'
    )
    expect(finding(look, line({ split: may }), about)).toBe(
      '60% were in Iceland, against none in the other months'
    )
  })

  it('does not say more when it is as many', () => {
    const look = country(row({ is: 'country', value: 'US' }, 30), row(iceland, 30))
    expect(finding(look, line({}), about)).toBe('30% were in the United States')
    const all = country(row({ is: 'country', value: 'US' }, 100), row(iceland, 30))
    expect(finding(all, line({}), about)).toBe('All of them were in the United States')
  })

  it('says that there is almost none among the others', () => {
    const look = country(loud(row(iceland, 60, 1)))
    expect(finding(look, line({ split: demo, others: 900 }), about, [demo])).toBe(
      '60% were in Iceland, against almost none of the 900 others'
    )
  })

  it('does not compare a number with itself when everybody did it', () => {
    const opened = { did: 'Opened' }
    const said = (others: number) => {
      const look = { kind: 'events', values: 1, first: true, rows: [row(opened, 100, others)] }
      return finding(look as ThreadLook, line({ split: iceland }), about, [iceland])
    }
    expect(said(200)).toBe('All of them did “Opened”, like everybody else')
    expect(said(190)).toBe('All of them did “Opened”, against 95% of the 200 others')
  })

  it('has nothing to add when most of them have not said it', () => {
    const unknown = country(row({ is: 'country', value: null }, 60), row(iceland, 30))
    expect(finding(unknown, line({}), about)).toBe('60% have no known country')
  })

  it('says when there is nothing else', () => {
    expect(finding(country(row(iceland, 100)), line({}), about)).toBe('All of them were in Iceland')
    expect(finding(country(), line({ people: 0 }), about)).toBe('Nobody did this')
  })

  it('says what came next, or that nothing did', () => {
    const next = (...rows: ThreadRow[]): ThreadLook => ({
      kind: 'next',
      values: rows.length,
      first: true,
      rows,
    })
    const thread = [demo]
    expect(finding(next(row(trends, 50), row(stopped, 20)), line({}), about, thread)).toBe(
      '50% then saw demo.example.com/trends, more than any other event'
    )
    expect(finding(next(row(trends, 20), loud(row(stopped, 70))), line({}), about, thread)).toBe(
      '70% stopped there'
    )
  })

  it('does not say again what a line above has said', () => {
    const events = (...rows: ThreadRow[]): ThreadLook => ({
      kind: 'events',
      values: rows.length,
      first: true,
      rows,
    })
    const thread = [demo, may]
    expect(finding(events(row(trends, 50), row({ did: 'signup' }, 20)), line({}), about)).toBe(
      '50% saw demo.example.com/trends, more than any other event'
    )
    expect(
      finding(events(row(trends, 50), row({ did: 'signup' }, 20)), line({}), about, thread)
    ).toBe('50% also saw demo.example.com/trends, more than any other event')
    expect(finding(events(), line({}), about, thread)).toBe('Nobody did anything else')
  })

  it('says how many come back', () => {
    const look = (...rows: ThreadRow[]): ThreadLook => ({
      kind: 'returned',
      values: rows.length,
      first: false,
      rows,
    })
    expect(finding(look(row(without(returned), 60), row(returned, 40)), line({}), about)).toBe(
      '40% came back on another day'
    )
    expect(finding(look(row(without(returned), 100)), line({}), about)).toBe(
      'Nobody came back on another day'
    )
  })

  it('says of a line that is folded only what the choice has not said', () => {
    const top = row({ is: 'country', value: 'US' }, 30)
    const look = country(top, row(iceland, 25))
    const said = (stitch: Stitch) => finding(look, line({}), about, [], stitch)
    expect(said(top.stitch)).toBe('30% were in the United States, more than in any other country')
    expect(said(iceland)).toBe('')
    expect(said(without(top.stitch))).toBe('')
    const only = country(row(iceland, 100))
    expect(finding(only, line({}), about, [], iceland)).toBe('')
  })

  it('counts people instead of percentages when they are very few', () => {
    const look = country(row({ is: 'country', value: 'US' }, 2), row(iceland, 1))
    expect(finding(look, line({ people: 3 }), about)).toBe(
      '2 of the 3 were in the United States, more than in any other country'
    )
    expect(finding(country(row(iceland, 1)), line({ people: 1 }), about)).toBe(
      'This person was in Iceland'
    )
  })
})

describe('the rows', () => {
  it.each([
    [demo, 'demo.example.com/dashboard'],
    [stopped, 'Stopped there'],
    [{ is: 'country', value: 'US' }, 'United States'],
    [{ is: 'country', value: null }, 'No country'],
    [{ is: 'referrer', value: null }, 'Direct or unknown'],
    [{ is: 'referrer', value: 'github.com' }, 'github.com'],
    [may, 'May'],
    [{ from: '2026-12-01', to: '2026-12-26' }, 'December so far'],
    [{ from: '2026-04-21', to: '2026-04-21' }, 'Apr 21'],
    [{ from: '2026-12-26', to: '2026-12-26' }, 'Today'],
    [{ from: '2026-09-14', to: '2026-09-20' }, 'Sep 14 to Sep 20'],
    [returned, 'Came back on another day'],
    [without(returned), 'Came on a single day'],
  ] satisfies [Stitch, string][])('%j is named', (stitch, name) => {
    expect(rowName(stitch, about)).toBe(name)
  })

  it.each([
    [demo, 'Without demo.example.com/dashboard'],
    [iceland, 'Not in Iceland'],
    [{ is: 'country', value: 'US' }, 'Not in the United States'],
    [{ is: 'referrer', value: 'github.com' }, 'Not from github.com'],
    [{ is: 'plan', value: 'Team' }, 'Not Team'],
    [may, 'Not in May'],
    [{ from: '2026-04-21', to: '2026-04-21' }, 'Not on Apr 21'],
    [{ from: '2026-12-26', to: '2026-12-26' }, 'Not today'],
    [{ from: '2026-05-01', to: '2026-05-31', event: 'Signed up' }, 'Without Signed up'],
    [{ is: 'country', value: null }, 'With a known country'],
    [{ is: 'referrer', value: null }, 'From a known referrer'],
    [stopped, 'Went on'],
    [returned, undefined], // they have a row too
  ] satisfies [Stitch, string | undefined][])(
    'those who are not in %j are named',
    (stitch, name) => {
      expect(restName(stitch, about)).toBe(name)
    }
  )
})

describe('the rows of a look', () => {
  const look = (kind: ThreadLook['kind'], ...counts: number[]): ThreadLook => ({
    kind,
    values: counts.length,
    first: true,
    rows: counts.map((people, i) => ({
      stitch: { is: 'country', value: String(i) },
      people,
      others: null,
      stands_out: false,
    })),
  })

  it('can have the same person several times', () => {
    expect(noteOf(look('property', 60, 50), 100)).toBe('Some of them are in several rows.')
    expect(noteOf(look('property', 60, 40), 100)).toBeUndefined()
  })

  it('need no such words when everybody does several things', () => {
    expect(noteOf(look('events', 60, 50), 100)).toBeUndefined()
  })

  it('are only the most common ones when there are too many', () => {
    expect(noteOf({ ...look('events', 60, 50), values: 1204 }, 100)).toBe(
      'Only the top 2 are here, out of 1,204.'
    )
    expect(noteOf({ ...look('property', 60, 50), values: 3 }, 100)).toBe(
      'Only the top 2 are here, out of 3. Some of them are in several rows.'
    )
  })
})

describe('a stitch among the rows', () => {
  const row = (stitch: Stitch, people: number): ThreadRow => ({
    stitch,
    people,
    others: null,
    stands_out: false,
  })
  const line: ThreadLine = {
    people: 160,
    others: 0,
    split: null,
    sql: '',
    looks: [
      { kind: 'events', values: 1, first: true, rows: [row(demo, 60)] },
      {
        kind: 'property',
        property: 'country',
        values: 1,
        first: false,
        rows: [row(iceland, 40)],
      },
      {
        kind: 'returned',
        values: 2,
        first: false,
        rows: [row(without(returned), 150), row(returned, 24)],
      },
    ],
  }

  it.each([
    [iceland, 40],
    [without(iceland), 120],
    [without(returned), 150],
    [{ is: 'country', value: 'FR' }, null],
  ] satisfies [Stitch, number | null][])('%j keeps %j people', (stitch, people) => {
    expect(countAfter(line, stitch)).toBe(people)
  })

  it('is the same one, whatever the order of its words', () => {
    expect(idOf({ value: 'IS', is: 'country', not: false })).toBe(idOf(iceland))
    expect(idOf(without(iceland))).not.toBe(idOf(iceland))
  })

  it.each([
    [demo, 'events'],
    [without(stopped), 'events'],
    [iceland, 'by-country'],
    [may, 'time'],
    [returned, 'returned'],
    [{ days: 7 }, null], // no line has it as a row
    [{ once: true }, null],
  ] satisfies [Stitch, string | null][])('%j comes from the look %j', (stitch, look) => {
    expect(lookOf(stitch)).toBe(look)
  })
})

describe('the address', () => {
  it('holds the whole thread', () => {
    const thread = [demo, without(trends)]
    expect(readThread(writeThread(thread))).toEqual(thread)
    expect(writeThread([])).toBeNull()
  })

  it.each([null, '', 'x', '{}', '[1]'])('is empty when it says %j', (text) => {
    expect(readThread(text)).toEqual([])
  })

  it('can say the opposite', () => {
    expect(opposite(demo)).toEqual(without(demo))
    expect(opposite(without(demo))).toEqual(demo)
  })
})
