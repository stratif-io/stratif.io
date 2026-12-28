import { hold } from '@stratif-io/design-system/test/hold'
import { withBox } from '@stratif-io/design-system/test/box'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { iconsIn, openPage, type Answer } from '@/test/app'
import { AnalysisPage } from '../AnalysisPage'

const AUTUMN = 'from=2026-09-14&to=2026-12-13&per=week'
const HABITS = {
  title: '75% of the people came in one week only',
  detail: '10 people of 400 came in 3 weeks or more.',
  columns: [
    { name: 'Weeks', kind: 'text' },
    { name: 'People', kind: 'number' },
  ],
  rows: [
    ['1', 300],
    ['2', 90],
    ['3', 10],
  ],
  sql: "SELECT … WHERE event_name = 'Signed up'",
}
const LIFECYCLE = {
  title: 'A typical week gains 40 people and loses 30',
  detail: '',
  columns: [
    { name: 'Week', kind: 'day' },
    { name: 'New', kind: 'number' },
    { name: 'Gone', kind: 'number' },
  ],
  rows: [
    ['2026-12-07', 1040, -30],
    ['2026-12-14', 12, null],
  ],
  sql: 'SELECT unit',
}
const SOURCES = {
  title: '80% of new people come from FR',
  detail: '',
  columns: [
    { name: 'country', kind: 'text' },
    { name: 'New people', kind: 'number' },
    { name: 'Then did it', kind: 'number' },
    { name: 'Share', kind: 'percent' },
  ],
  rows: [
    ['FR', 80, 20, 0.25],
    [null, 20, 0, 0],
  ],
  sql: 'SELECT place',
}
const ENGAGEMENT = {
  title: '30% of people with country FR came back on another day, against 5% of the others',
  detail: '',
  columns: [
    { name: 'country', kind: 'text' },
    { name: 'People', kind: 'number' },
    { name: 'Did a single thing', kind: 'number' },
    { name: 'Came back on another day', kind: 'number' },
    { name: 'Share who came back', kind: 'percent' },
  ],
  rows: [
    ['FR', 500, 350, 150, 0.3],
    [null, 400, 380, 20, 0.05],
    ['12 others', 100, 95, 5, 0.05],
  ],
  has_rest: true,
  sql: 'SELECT did',
}
/** Two people in five days at nine, and 41 every Monday at ten. */
const HOURS = {
  title: '10:00 is the busiest hour',
  detail: '',
  columns: [
    { name: 'Hour', kind: 'text' },
    { name: 'All week', kind: 'average' },
    { name: 'Monday', kind: 'average' },
  ],
  rows: Array.from({ length: 24 }, (_, hour) => [
    `${String(hour).padStart(2, '0')}:00`,
    { 9: 0.4, 10: 5.86 }[hour] ?? 0,
    { 10: 41 }[hour] ?? 0,
  ]),
  sql: 'SELECT at_hour',
}
const page = (path: string, answers: Record<string, Answer> = {}) =>
  openPage(
    <Routes>
      <Route path="/analysis/:id" element={<AnalysisPage />} />
    </Routes>,
    `/analysis/${path}${path.includes('?') ? '&' : '?'}${AUTUMN}`,
    {
      '/api/analyses/habits': HABITS,
      '/api/analyses/lifecycle': LIFECYCLE,
      '/api/analyses/sources': SOURCES,
      '/api/analyses/hours': HOURS,
      '/api/analyses/engagement': ENGAGEMENT,
      ...answers,
    }
  )
const title = (name: string) => screen.findByRole('heading', { name })
const word = (name: string | RegExp) => screen.findByRole('button', { name })
const sentence = () => document.querySelector('p')!.textContent
const cells = (row: HTMLElement) => [...row.children].map(({ textContent }) => textContent)

afterEach(() => vi.useRealTimers())

describe('the page of an analysis', () => {
  it('asks its question in words, and shows its answer', async () => {
    const { asked } = page('habits')
    expect(await title(HABITS.title)).toBeVisible()
    expect(screen.getByText(HABITS.detail)).toBeVisible()
    expect(sentence()).toMatch(/^During how many weeks did people do anything between Sep 14/)
    expect(asked('/api/analyses/habits')).toEqual([
      { connection_id: 'one', start_date: '2026-09-14', end_date: '2026-12-13', unit: 'week' },
    ])
  })

  it('knows that a page is seen, not done', async () => {
    page('habits?event=/demo')
    await title(HABITS.title)
    expect(sentence()).toMatch(/^During how many weeks did people see \/demo between Sep 14/)
  })

  it('asks again when a word changes', async () => {
    const { user, words, asked } = page('habits')
    await user.click(await word('Event: anything'))
    await user.click(await screen.findByRole('option', { name: 'Signed up' }))
    expect(words().event).toBe('Signed up')
    await waitFor(() => expect(asked('/api/analyses/habits')[0].event).toBe('Signed up'))
  })

  it('says several days, or weeks, where the question does', async () => {
    const { user, words } = page('habits')
    await user.click(await word('Unit: weeks'))
    await user.click(await screen.findByRole('option', { name: 'days' }))
    expect(words().per).toBe('day')
  })

  it('starts with a property and an event that make sense, and puts them in the address', async () => {
    const { words, asked } = page('sources')
    await title('80% of new people come from France')
    expect(words()).toMatchObject({ by: 'country', event: 'Upgraded plan' })
    expect(asked('/api/analyses/sources')[0]).toMatchObject({
      by: 'country',
      event: 'Upgraded plan',
    })
  })

  it('knows every property before it chooses one', async () => {
    const dimensions = [
      { value: 'country', label: 'Country' },
      { value: 'referrer', label: 'Referrer' },
    ]
    const late = () =>
      new Promise<object>((give) => setTimeout(() => give({ dimensions, measures: [] }), 80))
    const { words } = page('sources', { '/api/pivot/options': late })
    await waitFor(() => expect(words().by).toBe('referrer'))
  })

  it.each([
    [['plan', 'browser', 'country', 'utm_source'], 'utm_source'],
    [['plan', 'browser', 'country'], 'country'],
    [['plan', 'browser'], 'browser'],
    [['plan'], 'event_name'],
  ])('starts with what says the best where people come from: of %j, %s', async (names, by) => {
    const dimensions = names.map((value) => ({ value, label: value }))
    const { words } = page('sources', { '/api/pivot/options': { dimensions, measures: [] } })
    await waitFor(() => expect(words().by).toBe(by))
  })

  it('names in its answer the countries that the server gives as codes', async () => {
    const title = '31% of new people come from US'
    const rows = [['US', 31, 1, 0.03]]
    page('sources', { '/api/analyses/sources': { ...SOURCES, title, rows } })
    expect(
      await screen.findByRole('heading', {
        name: '31% of new people come from the United States',
      })
    ).toBeVisible()
  })

  it('says where people are instead of the name of their property', async () => {
    page('engagement?by=country')
    const title = '30% of people in France came back on another day, against 5% of the others'
    expect(await screen.findByRole('heading', { name: title })).toBeVisible()
  })

  it('names the browsers in the same way, the longest first', async () => {
    const answer = {
      ...SOURCES,
      title: '31% of new people come from edge-chromium',
      rows: [
        ['edge', 2, 0, 0],
        ['edge-chromium', 31, 1, 0.03],
      ],
    }
    page('sources?by=browser', {
      '/api/analyses/sources': answer,
      '/api/pivot/options': { dimensions: [{ value: 'browser', label: 'Browser' }], measures: [] },
    })
    expect(await title('31% of new people come from Edge')).toBeVisible()
  })

  it('shows what each property looks like', async () => {
    const { user } = page('sources')
    await user.click(await word('By: country'))
    const country = screen.getByRole('option', { name: 'country' })
    expect(country.querySelector('.lucide-flag')).toBeInTheDocument()
  })

  it('never keeps only one event when the question has its own', async () => {
    const { asked } = page('habits?f_event_name=Signed+up&f_country=FR')
    await title(HABITS.title)
    expect(asked('/api/analyses/habits')[0].filters).toBe('{"country":"FR"}')
  })

  it('can be about one event when the question has none', async () => {
    const { asked } = page('lifecycle?f_event_name=Signed+up')
    await title(LIFECYCLE.title)
    expect(asked('/api/analyses/lifecycle')[0].filters).toBe('{"event_name":"Signed up"}')
  })
})

it.each(['chart', 'table'])('shows the flag of a country in a %s', async (view) => {
  page(`sources?view=${view}`)
  expect(iconsIn(await screen.findByRole('row', { name: /France/ }))).toEqual(['fr'])
})

describe('the beads of an analysis', () => {
  withBox(900, 460)

  it('are a pack for each row, and a colour for each thing that they did', async () => {
    page('engagement?by=country')
    const said = '50 of 100 people, 35 did a single thing, 15 came back on another day'
    expect(await screen.findByRole('button', { name: `France: ${said}` })).toBeVisible()
    expect(screen.getByRole('button', { name: /^no country: 40 of 100 people/ })).toBeVisible()
    expect(screen.getByRole('img', { name: /^others: 10 of 100 people/ })).toBeVisible()
    expect(screen.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
      '83 did a single thing',
      '17 came back on another day',
    ])
  })

  it('open the people of a pack', async () => {
    const { user, path, words } = page('engagement?by=country')
    await user.click(await screen.findByRole('button', { name: /^France/ }))
    expect([path(), JSON.parse(words().thread)]).toEqual([
      '/thread',
      [{ analysis: 'engagement', count: 'People', row: 'FR', words: { by: 'country' } }],
    ])
  })
})

describe('the clock of an analysis', () => {
  withBox(1000, 460)
  const read = () => screen.getByRole('status').textContent

  it('says how many people come at an hour, on average', async () => {
    const { user } = page('hours')
    await title(HOURS.title)
    expect(read()).toBe('10:005.9 people a day')
    screen.getByRole('group', { name: /hour by hour/ }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(read()).toBe('09:001 person every 3 days')
  })

  const ON_MONDAYS = {
    '/api/analyses/hours': (asked: URLSearchParams) =>
      asked.get('day') === 'Monday' ? { ...HOURS, title: 'On Mondays, nobody sleeps' } : HOURS,
  }

  it('is about the day that is looked at, as its answer and its address', async () => {
    const { user, words, asked } = page('hours', ON_MONDAYS)
    await title(HOURS.title)
    expect(sentence()).toMatch(/^At what time do people do anything on any day, between Sep 14/)
    expect(asked('/api/analyses/hours')[0].day).toBeUndefined()
    await user.click(await word('Monday'))
    expect(await title('On Mondays, nobody sleeps')).toBeVisible()
    expect(sentence()).toMatch(/^At what time do people do anything on Mondays, between Sep 14/)
    expect(words().day).toBe('Monday')
    await user.click(await word('All week'))
    expect(await title(HOURS.title)).toBeVisible()
    expect(words().day).toBeUndefined()
  })

  it('takes this day from the question too', async () => {
    const { user } = page('hours', ON_MONDAYS)
    await user.click(await word('Day: any day'))
    const options = screen.getAllByRole('option')
    expect(options.map(({ textContent }) => textContent)).toEqual(['any day', 'Mondays'])
    await user.click(options[1])
    expect(await title('On Mondays, nobody sleeps')).toBeVisible()
    expect(await word('Monday')).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens the people of an hour, on this day', async () => {
    const { user, path, words } = page('hours?day=Monday', ON_MONDAYS)
    await title('On Mondays, nobody sleeps')
    expect(read()).toBe('10:0041 people on a Monday')
    screen.getByRole('group', { name: /hour by hour/ }).focus()
    await user.keyboard('{ArrowRight}{ArrowLeft}{Enter}')
    expect(path()).toBe('/thread')
    expect(JSON.parse(words().thread)).toMatchObject([
      { analysis: 'hours', count: 'Monday', row: '10:00' },
    ])
  })
})

describe('the table of an analysis', () => {
  const table = async (path: string) => {
    page(`${path}?view=table`)
    return (await screen.findAllByRole('row')).map(cells)
  }

  it('writes its values as people read them', async () => {
    expect(await table('sources')).toEqual([
      ['country', 'New people', 'Then did it', 'Share'],
      ['France', '80', '20', '25%'],
      ['no country', '20', '0', '0%'],
    ])
  })

  it('has decimals for an average', async () => {
    const [head, ...hours] = await table('hours')
    expect([head, ...hours.slice(9, 11)]).toEqual([
      ['Hour', 'All week', 'Monday'],
      ['09:00', '0.4', '0'],
      ['10:00', '5.9', '41'],
    ])
  })

  it('names its weeks, and leaves out what is not known yet', async () => {
    expect(await table('lifecycle')).toEqual([
      ['Week', 'New', 'Gone'],
      ['week of Dec 7', '1,040', '−30'],
      ['week of Dec 14', '12', '–'],
    ])
  })
})

describe('the people behind a number', () => {
  const open = async (path: string, name: string | RegExp, answers?: Record<string, Answer>) => {
    const opened = page(path, answers)
    await opened.user.click(await word(name))
    const { thread, from, to, ...words } = opened.words()
    const conditions = Object.keys(words).filter((name) => name.startsWith('f_'))
    return { path: opened.path(), thread: JSON.parse(thread), from, to, conditions }
  }

  it('are at the end of a thread', async () => {
    expect(await open('habits', '3: 10')).toMatchObject({
      path: '/thread',
      thread: [{ analysis: 'habits', count: 'People', row: '3', unit: 'week' }],
      from: '2026-09-14',
      to: '2026-12-13',
    })
  })

  it('are those of the question, with its words', async () => {
    const thread = {
      analysis: 'sources',
      count: 'Then did it',
      row: 'FR',
      words: { by: 'country', event: 'Upgraded plan' },
    }
    expect((await open('sources?view=table', 'France, Then did it: 20')).thread).toEqual([thread])
    cleanup()
    expect((await open('sources', '80')).thread).toEqual([{ ...thread, count: 'New people' }])
  })

  it('can come from the table, where each number has a name', async () => {
    const { thread } = await open('sources?view=table', 'no country, New people: 20')
    expect(thread).toMatchObject([{ count: 'New people', row: null }])
  })

  it('are not there where nobody is, for a percentage, or for all the others together', async () => {
    const rows = [...SOURCES.rows, ['12 others', 30, 4, 0.13]]
    page('sources?view=table', { '/api/analyses/sources': { ...SOURCES, rows, has_rest: true } })
    const table = within(await screen.findByRole('table'))
    expect(table.getAllByRole('button').map((one) => one.getAttribute('aria-label'))).toEqual([
      'France, New people: 80',
      'France, Then did it: 20',
      'no country, New people: 20',
    ])
  })

  it('keep the single event of a page only where the question has none', async () => {
    const conditions = 'f_event_name=Signed+up&f_country=FR'
    const habits = await open(`habits?${conditions}`, '3: 10')
    expect([habits.thread[0].filters, habits.conditions]).toEqual([undefined, ['f_country']])
    cleanup()
    const number = 'week of Dec 7, New: 1,040'
    const lifecycle = await open(`lifecycle?view=table&${conditions}`, number)
    expect(lifecycle.thread[0].filters).toEqual({ event_name: 'Signed up' })
    expect(lifecycle.conditions).toEqual(['f_country'])
  })

  it.each([
    ['2026-09-14', 'New', '2026-09-14', '2026-12-13'],
    ['2026-09-14', 'Gone', '2026-09-07', '2026-12-13'], // they came the week before
    ['2026-12-07', 'Gone', '2026-09-14', '2026-12-13'],
    ['2026-12-14', 'New', '2026-09-14', '2026-12-20'],
    ['2026-12-21', 'New', '2026-09-14', '2026-12-23'], // today
  ])('have the whole week of %s when they are %s', async (week, name, from, to) => {
    const answer = { ...LIFECYCLE, rows: [[week, 40, -30]] }
    const number = new RegExp(`, ${name}: `)
    expect(
      await open('lifecycle?view=table', number, { '/api/analyses/lifecycle': answer })
    ).toMatchObject({ from, to })
  })

  it('have all the days there are when the page has them', async () => {
    const opened = page('lifecycle?view=table&period=all')
    await opened.user.click(await word('week of Dec 7, Gone: −30'))
    expect(opened.words()).toMatchObject({ thread: expect.anything(), period: 'all' })
  })
})

describe('an analysis without an answer', () => {
  const tooFew = { '/api/analyses/sources': { ...SOURCES, title: 'Only 2 did it', rows: [] } }

  it('leads to everything there is when a period has too little to say', async () => {
    const { user, words } = page('sources', tooFew)
    await user.click(await word('See everything since Dec 25, 2024'))
    expect(words()).toMatchObject({ from: '2024-12-25', to: '2026-12-23' })
  })

  it('has nowhere to go when the period has everything already', async () => {
    const data = [{ date: '2026-09-14', count_events: 10 }]
    const { asked } = page('sources', { ...tooFew, '/api/pivot?date': { data } })
    await waitFor(() =>
      expect(asked('/api/pivot').map((one) => one.row_dimensions)).toContain('date')
    )
    await title('Only 2 did it')
    expect(screen.queryByRole('button', { name: /See everything/ })).toBeNull()
  })

  it('has no table when there is too little to say', async () => {
    const tooFew = { ...SOURCES, title: 'Only 2 people did it', columns: [], rows: [] }
    page('sources?view=table', { '/api/analyses/sources': tooFew })
    expect(await title('Only 2 people did it')).toBeVisible()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('shows its SQL', async () => {
    const { user } = page('habits?event=Signed+up')
    await user.click(await screen.findByRole('radio', { name: 'SQL' }))
    expect(await screen.findByText(/'Signed up'/)).toBeVisible()
  })

  it('says that nothing happened', async () => {
    page('habits', { '/api/analyses/habits': { rows: [], sql: 'SELECT 1' } })
    expect(await title('Nothing happened here')).toBeVisible()
  })

  it('has nothing to say about a warehouse without events', async () => {
    page('sources', { '/api/pivot?event_name': { data: [] } })
    expect(await title('Nothing happened here')).toBeVisible()
  })

  it('says why when the server cannot answer', async () => {
    page('habits', { '/api/analyses/habits': () => Promise.reject(new Error('Too slow')) })
    expect(await screen.findByRole('alert')).toHaveTextContent('Too slow')
  })

  it('says why when it cannot know the properties', async () => {
    page('sources', {
      '/api/pivot/options': () => Promise.reject(new Error('No table events')),
      '/api/connections/one/filters': { filter_fields: [] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('No table events')
  })

  it('says so when there is no such analysis', async () => {
    page('happiness')
    expect(await title('There is no analysis named “happiness”')).toBeVisible()
    expect(within(document.body).queryByRole('alert')).toBeNull()
  })
})

describe('what is held under the pointer', () => {
  withBox(1000, 500)

  it('is the new period of its question', async () => {
    const { words } = page('lifecycle?f_country=FR')
    const figure = await screen.findByRole('group', { name: /^people over time/ })
    hold(figure.querySelector('svg')!, 60, 780)()
    expect(words()).toEqual({
      ...{ conn: 'one', from: '2026-12-07', to: '2026-12-13', per: 'day' },
      f_country: 'FR',
    })
  })

  it('is never seen by the hour: nobody is gone for an hour', async () => {
    const rows = [
      ['2026-12-10', 40, -3],
      ['2026-12-11', 12, -5],
    ]
    const { words } = page('lifecycle?per=day', {
      '/api/analyses/lifecycle': { ...LIFECYCLE, rows },
    })
    const figure = await screen.findByRole('group', { name: /^people over time/ })
    hold(figure.querySelector('svg')!, 60, 780)()
    expect(words()).toMatchObject({ from: '2026-12-10', to: '2026-12-11', per: 'day' })
  })
})
