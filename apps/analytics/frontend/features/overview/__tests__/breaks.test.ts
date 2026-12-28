import { describe, expect, it } from 'vitest'
import type {
  Because,
  Break,
  ChangedReturn,
  ChangedStep,
  PeopleLeaving,
  SourceStopped,
} from '@/types'
import { detailOf, nameOf, saysOf, titleOf } from '../breaks'

const about = {
  properties: [
    { name: 'app_version', label: 'app version', category: 'other' },
    { name: 'country', label: 'country', category: 'geography' },
    { name: 'platform', label: 'platform', category: 'device' },
    { name: 'plan', label: 'plan', category: 'user' },
    { name: 'is_member', label: 'is member', category: 'user' },
    { name: 'channel', label: 'channel', category: 'marketing' },
  ],
  analyses: [],
  now: new Date(2026, 11, 27, 15),
}
const STEP: ChangedStep = {
  kind: 'step',
  start: 'Opened checkout',
  end: 'Paid',
  group: { platform: 'Android' },
  from: '2026-11-16',
  to: '2026-12-26',
  people: 1300,
  share: 0.42,
  elsewhere: 0.9,
  before: 0.94,
  weeks: [],
  sql: '',
}
const LEAVING: PeopleLeaving = {
  kind: 'people',
  group: { plan: 'Team' },
  from: '2026-11-15',
  to: '2026-12-26',
  came: { from: '2026-10-18', to: '2026-11-14' },
  away: { from: '2026-12-13', to: '2026-12-26' },
  people: 300,
  gone: 260,
  elsewhere: 0.11,
  weeks: [],
  sql: '',
}
const step = (more: Partial<ChangedStep>): ChangedStep => ({ ...STEP, ...more })
/** What people read, with the number that they can click between brackets. */
const read = (one: Break, isBetter = false) =>
  saysOf(one, about, isBetter)
    .map((piece) => (typeof piece === 'string' ? piece : `[${piece.text}]`))
    .join('')

describe('a step that people no longer end', () => {
  it('says where, how often, and against what', () => {
    expect(titleOf(STEP, about)).toBe(
      'On Android, “Opened checkout” leads to “Paid” 42% of the time, against 90% elsewhere'
    )
    expect(detailOf(STEP, about)).toBe(
      'Since Nov 16, 1,300 people did “Opened checkout”. Before, it led to “Paid” within a day 94% of the time.'
    )
  })

  it.each([
    [
      { app_version: '5.2', platform: 'Android', country: 'FR' },
      'On Android in France with app version 5.2',
    ],
    [{ plan: 'Team', app_version: '5.2' }, 'With plan Team and app version 5.2'],
    [
      { is_member: 'true', plan: 'Team', app_version: '5' },
      'With “is member” true, plan Team and app version 5',
    ],
  ])('says the place first, then what these people have: %j', (group, said) => {
    expect(titleOf(step({ group }), about)).toBe(
      `${said}, “Opened checkout” leads to “Paid” 42% of the time, against 90% elsewhere`
    )
  })

  it('compares everybody with the past', () => {
    const everybody = step({ group: {}, elsewhere: null })
    expect(titleOf(everybody, about)).toBe(
      '“Opened checkout” leads to “Paid” 42% of the time, against 94% before'
    )
    expect(detailOf(everybody, about)).toBe('Since Nov 16, 1,300 people did “Opened checkout”.')
  })

  it('compares a group with its past when there is almost nobody else', () => {
    expect(titleOf(step({ elsewhere: null }), about)).toBe(
      'On Android, “Opened checkout” leads to “Paid” 42% of the time, against 94% before'
    )
  })

  it('has nothing before a new version', () => {
    expect(detailOf(step({ before: null }), about)).toBe(
      'Since Nov 16, 1,300 people did “Opened checkout”.'
    )
  })

  it('has one more figure when two shares look the same', () => {
    const everybody = { group: {}, elsewhere: null }
    expect(titleOf(step({ ...everybody, share: 0.0383, before: 0.0434 }), about)).toBe(
      '“Opened checkout” leads to “Paid” 3.8% of the time, against 4.3% before'
    )
    expect(titleOf(step({ ...everybody, share: 0.0434, before: 0.0383 }), about, true)).toBe(
      '“Opened checkout” leads to “Paid” 4.3% of the time, up from 3.8%'
    )
  })

  it('has a word for a step that nobody ends', () => {
    expect(titleOf(step({ share: 0, elsewhere: 0.59 }), about)).toBe(
      'On Android, “Opened checkout” never leads to “Paid”, against 59% of the time elsewhere'
    )
  })

  it('sees a page', () => {
    const pages = step({ start: '/pricing', end: '/signup' })
    expect(titleOf(pages, about)).toBe(
      'On Android, /pricing leads to /signup 42% of the time, against 90% elsewhere'
    )
    expect(detailOf(pages, about)).toBe(
      'Since Nov 16, 1,300 people saw /pricing. Before, it led to /signup within a day 94% of the time.'
    )
  })

  it('says it once when it comes after another one', () => {
    expect(read(STEP)).toBe(
      'On Android, “Opened checkout” leads to “Paid” 42% of the time, against 90% elsewhere. Since Nov 16, [1,300 people] did “Opened checkout”.'
    )
  })
})

describe('the name of some people, at the end of their line', () => {
  it.each([
    [{ country: 'SG' }, 'Singapore'],
    [{ plan: 'Team' }, 'plan Team'],
    [{ app_version: '5.2', platform: 'Android' }, 'Android 5.2'],
    [{ channel: 'A very long name of a campaign' }, 'A very long name of a…'],
  ])('is short: %j', (group, name) => {
    expect(nameOf(group, about)).toBe(name)
  })
})

const MORE: Because = {
  group: { plan: 'Free' },
  people: 800,
  part: 0.6,
  part_before: 0.25,
  share: 0.4,
  share_before: 0.41,
  elsewhere: 0.75,
}
const EVERYBODY = { group: {}, elsewhere: null, because: MORE }

describe('a step that everybody ends less, because others come', () => {
  const others = step({ ...EVERYBODY, share: 0.54, before: 0.67 })

  it('says who comes more, and what they have always done', () => {
    expect(titleOf(others, about)).toBe(
      '“Opened checkout” leads to “Paid” 54% of the time, against 67% before'
    )
    expect(detailOf(others, about)).toBe(
      'Since Nov 16, “Opened checkout” happens more often with plan Free: 60% of the time, against 25% before. There, 800 people did it, and it led to “Paid” 40% of the time, as before, against 75% elsewhere.'
    )
  })

  it('has fewer numbers next to its figure, and the one of these people', () => {
    expect(read(others)).toBe(
      '“Opened checkout” leads to “Paid” 54% of the time, against 67% before. Since Nov 16, “Opened checkout” happens more often with plan Free. There, [800 people] did it, and it led to “Paid” 40% of the time, against 75% elsewhere.'
    )
  })

  it('has a word for those who never came before, and never end it', () => {
    const because = { group: { country: 'SG' }, part_before: 0, share: 0, share_before: null }
    const robots = step({
      ...EVERYBODY,
      start: '/home',
      end: '/product',
      because: { ...MORE, ...because },
    })
    expect(detailOf(robots, about)).toBe(
      'Since Nov 16, /home is seen more often in Singapore: 60% of the time, against never before. There, 800 people saw it, and it never led to /product, against 75% of the time elsewhere.'
    )
  })

  it('does not say that they do as before when they do a little less', () => {
    const because = { ...MORE, share_before: 0.46 }
    expect(detailOf(step({ ...others, because }), about)).toMatch(
      /led to “Paid” 40% of the time, against 75% elsewhere\.$/
    )
  })

  it('says nothing of what comes after the page', () => {
    const until = new Date(2026, 11, 26)
    expect(detailOf(others, { ...about, until })).toMatch(
      /^Between Nov 16 and Dec 26, “Opened checkout” happened more often with plan Free:/
    )
  })

  it('goes up as well', () => {
    const better = step({ ...EVERYBODY, share: 0.67, before: 0.54 })
    expect(read(better, true)).toBe(
      '“Opened checkout” leads to “Paid” 67% of the time, up from 54%. Since Nov 16, “Opened checkout” happens more often with plan Free. There, [800 people] did it, and it led to “Paid” 40% of the time, against 75% elsewhere.'
    )
    expect(read({ ...better, because: undefined }, true)).toBe(
      '“Opened checkout” leads to “Paid” 67% of the time, up from 54%. Since Nov 16, [1,300 people] did “Opened checkout”.'
    )
  })
})

// It is known a week later: until then, they can still come back.
const RETURN: ChangedReturn = {
  kind: 'return',
  group: {},
  from: '2026-11-16',
  to: '2026-12-19',
  people: 1300,
  share: 0.31,
  elsewhere: null,
  before: 0.39,
  because: { ...MORE, group: { channel: 'Ads' }, share: 0.12, share_before: null, elsewhere: 0.53 },
  weeks: [],
  sql: '',
}

describe('new people who no longer come back', () => {
  it('says where more of them come from', () => {
    expect(titleOf(RETURN, about)).toBe(
      '31% of new people come back within a week, against 39% before'
    )
    expect(detailOf(RETURN, about)).toBe(
      'Since Nov 16, more of them come from Ads: 60%, against 25% before. 12% of these 800 people came back, against 53% of the others.'
    )
    expect(read(RETURN)).toBe(
      '31% of new people come back within a week, against 39% before. Since Nov 16, more of them come from Ads. 12% of these [800 people] came back, against 53% of the others.'
    )
  })

  it('comes from a country, and has a word for nobody', () => {
    const because = { group: { country: 'SG' }, part_before: 0, share: 0 }
    expect(detailOf({ ...RETURN, because: { ...RETURN.because!, ...because } }, about)).toBe(
      'Since Nov 16, more of them come from Singapore: 60%, against none before. None of these 800 people came back, against 53% of the others.'
    )
  })

  it('starts a sentence with a few of them', () => {
    const those = { ...RETURN.because!, share: 0.003 }
    expect(detailOf({ ...RETURN, because: those }, about)).toMatch(
      / before\. Under 1% of these 800 people came back/
    )
  })

  it('has a word for a few of them', () => {
    const those = { ...RETURN.because!, part_before: 0.003 }
    expect(detailOf({ ...RETURN, because: those }, about)).toMatch(
      /60%, against almost none before/
    )
    expect(detailOf(step({ ...EVERYBODY, because: those }), about)).toMatch(
      /60% of the time, against almost never before/
    )
  })

  it('says for whom, and what it was', () => {
    const android = {
      ...{ group: { platform: 'Android' }, share: 0.12, elsewhere: 0.4 },
      because: undefined,
    }
    const some: ChangedReturn = { ...RETURN, ...android }
    expect(titleOf(some, about)).toBe(
      'On Android, 12% of new people come back within a week, against 40% elsewhere'
    )
    expect(detailOf(some, about)).toBe(
      'Since Nov 16, 1,300 people came for the first time. Before, 39% came back.'
    )
    expect(read(some)).toBe(
      'On Android, 12% of new people come back within a week, against 40% elsewhere. Since Nov 16, [1,300 people] came for the first time.'
    )
    expect(titleOf({ ...some, share: 0 }, about)).toBe(
      'On Android, no new person comes back within a week, against 40% elsewhere'
    )
  })

  it('is over a week later than the rest', () => {
    expect(titleOf({ ...RETURN, to: '2026-12-10' }, about)).toBe(
      '31% of new people came back within a week, against 39% before'
    )
    expect(detailOf({ ...RETURN, to: '2026-12-10' }, about)).toMatch(
      /^Between Nov 16 and Dec 10, more of them came from Ads: 60%/
    )
  })

  it('goes up as well', () => {
    const better = { ...RETURN, share: 0.39, before: 0.31, because: undefined }
    expect(read(better, true)).toBe(
      '39% of new people come back within a week, up from 31%. Since Nov 16, [1,300 people] came for the first time.'
    )
  })
})

const STOPPED: SourceStopped = {
  kind: 'source',
  group: { channel: 'Ads' },
  from: '2026-11-16',
  to: '2026-12-26',
  people: 20,
  before: 250,
  also: [],
  gained: { value: 'Direct', people: 240 },
  weeks: [],
  sql: '',
}

describe('a place where people no longer come from', () => {
  const stopped = (more: Partial<SourceStopped>) => detailOf({ ...STOPPED, ...more }, about)

  it('says how many, and where they may be', () => {
    expect(titleOf(STOPPED, about)).toBe('20 people a week come from Ads, against 250 before')
    expect(stopped({})).toBe(
      'In the weeks after Nov 16, 240 more people a week came from Direct: they may be the same, with another label.'
    )
    expect(read(STOPPED)).toBe(`${titleOf(STOPPED, about)}. ${stopped({})}`)
  })

  it('has a word for one, and for nobody', () => {
    expect(titleOf({ ...STOPPED, people: 1 }, about)).toBe(
      '1 person a week comes from Ads, against 250 before'
    )
    expect(titleOf({ ...STOPPED, people: 0 }, about)).toBe(
      'Nobody comes from Ads any more, against 250 people a week before'
    )
    // Two of them in seven weeks.
    expect(titleOf({ ...STOPPED, people: 0.3 }, about)).toBe(
      'Almost nobody comes from Ads any more, against 250 people a week before'
    )
  })

  it('says when nothing tells any more where they come from', () => {
    expect(stopped({ gained: { value: null, people: 240 } })).toBe(
      'In the weeks after Nov 16, 240 more people a week came directly or from an unknown channel: they may be the same, without their label.'
    )
  })

  it('and when they are nowhere', () => {
    expect(stopped({ gained: null })).toBe('It has been like this since Nov 16.')
    expect(stopped({ gained: null, also: ['Video', 'Posters'] })).toBe(
      'It is the same for Video and Posters. It has been like this since Nov 16.'
    )
    expect(stopped({ gained: null, to: '2026-12-12' })).toBe(
      'It was like this between Nov 16 and Dec 12.'
    )
    expect(stopped({ also: ['a', 'b', 'c', 'd'] })).toBe(
      'It is the same for 4 other channels. In the weeks after Nov 16, 240 more people a week came from Direct: they may be the same, with another label.'
    )
  })

  it('says nothing of today when the page ends before', () => {
    const until = new Date(2026, 11, 26)
    expect(titleOf(STOPPED, { ...about, until })).toBe(
      '20 people a week came from Ads, against 250 before'
    )
    expect(titleOf({ ...STOPPED, people: 0 }, { ...about, until })).toBe(
      'Nobody came from Ads any more, against 250 people a week before'
    )
  })
})

describe('people who no longer come', () => {
  it('says who, how many, and against what', () => {
    expect(titleOf(LEAVING, about)).toBe(
      '260 of the 300 people with plan Team stopped coming, against 11% of the others'
    )
    expect(detailOf(LEAVING, about)).toBe(
      // One of them can be back today.
      'They came between Oct 18 and Nov 14, and not once between Dec 13 and Dec 26.'
    )
  })

  it('says nothing of what comes after the page', () => {
    const until = new Date(2026, 11, 26)
    expect(detailOf(LEAVING, { ...about, until })).toBe(
      'They came between Oct 18 and Nov 14, and not once between Dec 13 and Dec 26.'
    )
    expect(detailOf(STEP, { ...about, until })).toBe(
      'Between Nov 16 and Dec 26, 1,300 people did “Opened checkout”. Before, it led to “Paid” within a day 94% of the time.'
    )
    expect(titleOf(STEP, { ...about, until })).toBe(
      'On Android, “Opened checkout” led to “Paid” 42% of the time, against 90% elsewhere'
    )
  })

  it('says until when it counts, when the last days are not loaded yet', () => {
    const late = { to: '2026-12-23' }
    expect(detailOf(step({ ...late, before: null }), about)).toBe(
      'Between Nov 16 and Dec 23, 1,300 people did “Opened checkout”.'
    )
    expect(titleOf(step(late), about)).toBe(titleOf(STEP, about))
    const away = { ...LEAVING.away, ...late }
    expect(detailOf({ ...LEAVING, away }, about)).toBe(
      'They came between Oct 18 and Nov 14, and not once between Dec 13 and Dec 23.'
    )
  })

  it('has a word for a single day', () => {
    const yesterday = step({ from: '2026-12-26', before: null })
    expect(detailOf(yesterday, { ...about, until: new Date(2026, 11, 26) })).toBe(
      'Yesterday, 1,300 people did “Opened checkout”.'
    )
  })

  it('says nothing of today when the warehouse stopped weeks ago', () => {
    const now = new Date(2027, 0, 20)
    expect(detailOf(LEAVING, { ...about, now })).toBe(
      'They came between Oct 18 and Nov 14, 2026, and not once between Dec 13 and Dec 26, 2026.'
    )
    expect(titleOf(step({ share: 0 }), { ...about, now })).toBe(
      'On Android, “Opened checkout” never led to “Paid”, against 90% of the time elsewhere'
    )
  })

  it('says when they came next to its figure', () => {
    expect(read(LEAVING)).toBe(
      '[260 of the 300 people] with plan Team who came between Oct 18 and Nov 14 stopped coming, against 11% of the others.'
    )
  })
})
