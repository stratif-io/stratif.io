import { describe, expect, it } from 'vitest'
import type { Stitch, Story, StoryMoment, ThreadLine } from '@/types'
import { asksMore, cameIn, changeOfHabit, chapterOf, type Piece } from '../story'

const about = {
  properties: [{ name: 'country', label: 'country', category: 'geography' }],
  analyses: [],
  now: new Date(2026, 11, 27, 15),
}
const month = (number: number) => {
  const two = String(number).padStart(2, '0')
  return { from: `2026-${two}-01`, to: `2026-${two}-${new Date(2026, number, 0).getDate()}` }
}
const FEBRUARY = month(2)
const line = (more: Partial<ThreadLine>): ThreadLine => ({
  people: 540,
  others: 1500,
  split: month(8),
  looks: [],
  sql: '',
  ...more,
})
/** What people read, with the numbers that they can click between brackets. */
const read = (pieces: Piece[]) =>
  pieces.map((piece) => (typeof piece === 'string' ? piece : `[${piece.text}]`)).join('')
const clicks = (pieces: Piece[]) =>
  pieces.flatMap((piece) => (typeof piece === 'string' ? [] : [piece.sew]))
const told = (moment: StoryMoment, unit: Story['unit'] = 'month', known?: ThreadLine) => {
  const { title, says, adds } = chapterOf(moment, { unit, moments: [moment] }, about, known)
  return [title, read(says), read(adds)]
}

describe('a chapter of the story', () => {
  it('says when it started, and its busiest day', () => {
    const day = { from: '2026-02-17', to: '2026-02-17', people: 90, is_record: true }
    const start: StoryMoment = {
      kind: 'start',
      ...FEBRUARY,
      people: 310,
      first_day: '2026-02-09',
      is_record: false,
      day,
    }
    expect(told(start)).toEqual([
      'February, the start',
      'The first event was on Feb 9. [310 people] came that month.',
      '[90 of them] came on Feb 17, still the busiest day.',
    ])
    const { says, adds } = chapterOf(start, { unit: 'month', moments: [start] }, about)
    expect(clicks([...says, ...adds])).toEqual([
      [FEBRUARY],
      [{ from: '2026-02-17', to: '2026-02-17' }],
    ])
    expect(told({ ...start, is_record: true, day: undefined })[1]).toBe(
      'The first event was on Feb 9. [310 people] came that month, still the most.'
    )
  })

  it('says how many came in a quiet time', () => {
    const calm = { kind: 'quiet', from: month(4).from, to: month(5).to } as const
    expect(told({ ...calm, each: 140, people: 265 })).toEqual([
      'April and May, the calm',
      'About 140 people a month. [265 people] in all.',
      '',
    ])
    expect(told({ ...calm, to: month(7).to, each: 140, people: 500 })[0]).toBe(
      'April to July, the calm'
    )
    expect(told({ ...calm, each: 0, people: 0 })[1]).toBe('Nobody came.')
  })

  const rise: StoryMoment = {
    kind: 'rise',
    ...month(6),
    people: 210,
    before: { ...month(5), people: 140 },
    until: null,
  }

  it.each([
    [{}, '[210 people], 50% more than in May. It has not gone back since.'],
    [{ until: month(9) }, '[210 people], 50% more than in May. It holds until September.'],
    [{ until: undefined }, '[210 people], 50% more than in May.'],
    [{ until: undefined, people: 280 }, '[280 people], twice as many as in May.'],
    [{ until: undefined, people: 560 }, '[560 people], 4 times as many as in May.'],
    [{ until: undefined, people: 322 }, '[322 people], 2.3 times as many as in May.'],
    [
      { until: undefined, before: { ...month(5), people: 0 } },
      '[210 people], after nobody in May.',
    ],
  ])('compares a rise with what was before: %j', (more, words) => {
    expect(told({ ...rise, ...more } as StoryMoment)[1]).toBe(words)
  })

  it('calls it a take-off after a calm', () => {
    const calm: StoryMoment = {
      kind: 'quiet',
      from: month(4).from,
      to: month(5).to,
      each: 140,
      people: 265,
    }
    const titleOf = (...moments: StoryMoment[]) =>
      chapterOf(rise, { unit: 'month', moments }, about).title
    expect(titleOf(rise)).toBe('June, the rise')
    expect(titleOf(calm, rise)).toBe('June, the take-off')
  })

  it('says how much a fall takes', () => {
    const fall: StoryMoment = { ...rise, kind: 'fall', people: 70, until: month(7) }
    expect(told(fall).slice(0, 2)).toEqual([
      'June, the drop',
      '[70 people], 50% fewer than in May. It lasts until July.',
    ])
    expect(told({ ...fall, until: null })[1]).toMatch(/ It has not come back since\.$/)
    expect(told({ ...fall, until: undefined, people: 0 })[1]).toBe('Nobody came, after 140 in May.')
  })

  it('adds who came more than usual', () => {
    const record: StoryMoment = {
      kind: 'record',
      ...month(8),
      people: 540,
      before: { ...month(7), people: 400 },
    }
    const iceland: Stitch = { is: 'country', value: 'IS' }
    const known = line({
      looks: [
        // What they do is told by the habits: a month is shorter than all that came before it.
        {
          kind: 'events',
          values: 1,
          first: true,
          lead: 0.9,
          rows: [{ stitch: { did: '/pricing' }, people: 500, others: 40, stands_out: true }],
        },
        {
          kind: 'property',
          property: 'os',
          values: 1,
          first: false,
          lead: 0.2,
          rows: [
            { stitch: { is: 'os', value: 'Linux' }, people: 90, others: 50, stands_out: true },
          ],
        },
        {
          kind: 'property',
          property: 'country',
          values: 2,
          first: false,
          lead: 0.5,
          rows: [
            { stitch: { is: 'country', value: 'US' }, people: 200, others: 600, stands_out: false },
            { stitch: iceland, people: 80, others: 30, stands_out: true },
          ],
        },
      ],
    })
    expect(told(record, 'month', known)).toEqual([
      'August, the record',
      '[540 people], 35% more than in July.',
      '[80 of them] were in Iceland: 15%, against 2% before.',
    ])
    const { adds } = chapterOf(record, { unit: 'month', moments: [record] }, about, known)
    expect(clicks(adds)).toEqual([[month(8), iceland]])
    expect(told(record, 'month', line({}))[2]).toBe('')
    // Nothing comes before the start.
    const start: StoryMoment = {
      kind: 'start',
      ...month(8),
      people: 540,
      first_day: '2026-08-02',
      is_record: true,
    }
    expect(told(start, 'month', known)[2]).toBe(
      '[80 of them] were in Iceland: 15%, against 2% in the other months.'
    )
    // A day says more: it is where they come from.
    const day = { from: '2026-08-20', to: '2026-08-20', people: 210, is_record: false }
    expect(told({ ...record, day }, 'month', known)[2]).toBe('[210 of them] came on Aug 20.')
  })

  it('says that a month is not over', () => {
    const now: StoryMoment = { kind: 'now', ...month(12), people: 420, is_record: false }
    expect(told(now)).toEqual(['December, so far', '[420 people] in 27 days.', ''])
    expect(told({ ...now, is_record: true })[1]).toBe(
      '[420 people] in 27 days: already the record.'
    )
  })

  it('does not say twice that they all came on the same day', () => {
    const today = { from: '2026-12-27', to: '2026-12-27', people: 51 }
    const first: StoryMoment = { ...today, kind: 'now', is_record: false }
    const day = { ...today, is_record: false }
    expect(told({ ...first, day }).slice(1)).toEqual(['[51 people] in one day.', ''])
    expect(told({ ...first, from: '2026-12-26', people: 80, day }).slice(1)).toEqual([
      '[80 people] in 2 days.',
      '[51 of them] came today.',
    ])
  })

  it('says from where to where a climb goes', () => {
    const week = (from: string, to: string, people: number) => ({ from, to, people })
    const climb: StoryMoment = {
      kind: 'climb',
      from: '2026-09-28',
      to: '2026-12-20',
      first: week('2026-09-28', '2026-10-04', 300),
      last: week('2026-12-14', '2026-12-20', 8100),
    }
    expect(told(climb, 'week')).toEqual([
      'Sep 28 to Dec 20, the climb',
      'From [300 people] a week to [8,100], 27 times as many.',
      '',
    ])
    const slide: StoryMoment = { ...climb, kind: 'slide', first: climb.last, last: climb.first }
    expect(told(slide, 'week').slice(0, 2)).toEqual([
      'Sep 28 to Dec 20, the decline',
      'From [8,100 people] a week to [300], 96% fewer.',
    ])
  })

  it('says that a steady time had a day far above the others', () => {
    const steady: StoryMoment = {
      kind: 'steady',
      ...{ from: '2026-11-30', to: '2026-12-20' },
      each: 2336,
      people: 6271,
      day: { from: '2026-11-30', to: '2026-11-30', people: 883, usual: 350 },
    }
    expect(told(steady, 'week')[2]).toBe('[883 of them] came on Nov 30, 2.5 times a usual Monday.')
    expect(told({ ...steady, day: undefined }, 'week')[2]).toBe('')
  })

  it.each([
    [190, 'Only [190 of them] came on Dec 8, against 1,200 on a usual Tuesday.'],
    [0, 'Nobody came on Dec 8, against 1,200 on a usual Tuesday.'],
  ])('does not call a time steady without its empty day: %d people', (people, sentence) => {
    const day = { from: '2026-12-08', to: '2026-12-08' }
    const steady: StoryMoment = {
      kind: 'steady',
      ...{ from: '2026-12-07', to: '2026-12-20' },
      each: 2900,
      people: 5000,
      empty_day: { ...day, people, usual: 1200 },
    }
    expect(told(steady, 'week')[2]).toBe(sentence)
    const busy = { from: '2026-12-13', to: '2026-12-13', people: 3000, usual: 1500 }
    expect(told({ ...steady, day: busy }, 'week')[2]).toBe(
      `[3,000 of them] came on Dec 13, twice a usual Sunday. ${sentence}`
    )
  })

  it('names the weeks, the days and the other years', () => {
    const steady: StoryMoment = {
      kind: 'steady',
      from: '2026-11-30',
      to: '2026-12-20',
      each: 34,
      people: 95,
    }
    expect(told(steady, 'week').slice(0, 2)).toEqual([
      'Nov 30 to Dec 20, steady',
      'About 34 people a week. [95 people] in all.',
    ])
    const best = { kind: 'record', from: '2026-12-14', to: '2026-12-20', people: 60 } as const
    expect(told({ ...best, before: week(40) }, 'week').slice(0, 2)).toEqual([
      'Week of Dec 14, the record',
      '[60 people], 50% more than in the week before.',
    ])
    expect(told({ ...best, from: '2026-12-18', to: '2026-12-18' }, 'day').slice(0, 2)).toEqual([
      'Dec 18, the record',
      '[60 people], the most in a day.',
    ])
    expect(told({ ...best, from: '2025-12-01', to: '2025-12-31' })[0]).toBe(
      'December 2025, the record'
    )
    // The period starts on a Friday. The week is still the one of its Monday, as on the curve.
    expect(told({ ...best, from: '2026-09-25', to: '2026-09-27' }, 'week')[0]).toBe(
      'Week of Sep 21, the record'
    )
  })

  it('looks no further than the number of a few people', () => {
    const few = { kind: 'now', ...month(12), people: 31, is_record: false } as const
    expect(asksMore(few)).toBe(false)
    expect(asksMore({ ...few, people: 310 })).toBe(true)
    // The day, or the whole time, says it all.
    const day = { from: '2026-12-08', to: '2026-12-08', people: 90, is_record: true }
    expect(asksMore({ ...few, people: 310, day })).toBe(false)
    expect(asksMore({ kind: 'quiet', ...month(12), each: 310, people: 900 })).toBe(false)
  })
  const week = (people: number) => ({ from: '2026-12-07', to: '2026-12-13', people })
})

describe('what people do', () => {
  const change = {
    event: '/pricing',
    from: '2026-03-01',
    to: '2026-12-31',
    is_new: false,
    by_others: false,
    people: 900,
    of: 1500,
    before: { people: 160, of: 800 },
  }
  const says = (more: Partial<typeof change> = {}) =>
    changeOfHabit({ ...change, ...more }, 'month', about)

  it('says what they do more, or less, than before', () => {
    expect(read(says())).toBe(
      'Since March, 60% of the people saw /pricing, against 20% before: [900 people].'
    )
    expect(clicks(says())).toEqual([[{ from: change.from, to: change.to }, { did: '/pricing' }]])
  })

  it('says that others came, when as many people do it as before', () => {
    expect(read(says({ by_others: true, people: 90 }))).toBe(
      'More people have come since March, and 6% of them saw /pricing, against 20% before: [90 people].'
    )
    expect(read(says({ by_others: true, people: 90, of: 100 }))).toBe(
      'Fewer people have come since March, and 90% of them saw /pricing, against 20% before: [90 people].'
    )
  })

  it('says what is new, and what nobody does any more', () => {
    expect(read(says({ event: 'export', is_new: true, before: { people: 0, of: 800 } }))).toBe(
      'New since March: 60% of the people did “export”, [900 people].'
    )
    expect(read(says({ people: 0 }))).toBe('Since March, nobody saw /pricing.')
  })
})

describe('the title of everything there is', () => {
  it.each([
    ['2026-12-27', 'one day'],
    ['2026-12-16', 'twelve days'],
    ['2026-11-08', 'seven weeks'],
    ['2026-09-27', 'three months'],
    ['2026-06-11', 'six and a half months'],
    ['2025-06-20', '18 months'],
    ['2024-12-30', 'two years'],
    ['2024-06-20', 'two and a half years'],
    ['2020-12-20', 'six years'],
  ])('since %s, it is %s', (from, words) => {
    expect(cameIn(2500, { from, to: '2026-12-27' })).toBe(`2,500 people came in ${words}`)
  })

  it('stops with the last event', () => {
    expect(cameIn(2500, { from: '2020-11-01', to: '2021-01-31' })).toBe(
      '2,500 people came in three months'
    )
  })
})
