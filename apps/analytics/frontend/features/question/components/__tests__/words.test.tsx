import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { Sentence } from '@stratif-io/design-system'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { iconsIn, openPage } from '@/test/app'
import { Ending } from '../Ending'
import { EventWord } from '../EventWord'
import { PeriodWord } from '../PeriodWord'
import { UnitWord } from '../UnitWord'

const AUTUMN = '/trends?from=2026-09-14&to=2026-12-13&per=week'
const word = (name: string | RegExp) => screen.getByRole('button', { name })
const options = () => screen.getAllByRole('option').map((option) => option.textContent)
const sentence = () => document.querySelector('p')!.textContent

afterEach(() => vi.useRealTimers())

describe('PeriodWord', () => {
  const page = () =>
    openPage(
      <Sentence>
        Events, <PeriodWord />
      </Sentence>,
      AUTUMN
    )

  it('reads as a part of the sentence', () => {
    page()
    expect(sentence()).toBe('Events, between Sep 14 and Dec 13')
  })

  it('offers the usual periods', async () => {
    const { user, words } = page()
    await user.click(word(/^Period/))
    await user.click(word('Last 30 days'))
    expect(words()).toMatchObject({ from: '2026-11-24', to: '2026-12-23', per: 'day' })
    expect(screen.queryByRole('button', { name: 'Last 30 days' })).not.toBeInTheDocument()
  })

  it('takes exact days and hours', async () => {
    const { user, words } = page()
    await user.click(word(/^Period/))
    fireEvent.change(screen.getByLabelText('First day'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('from'), { target: { value: '09:30' } })
    fireEvent.change(screen.getByLabelText('Last day'), { target: { value: '2026-12-02' } })
    await user.click(word('Show these days'))
    expect(words()).toMatchObject({ from: '2026-12-01T09:30', to: '2026-12-02' })
  })

  it('says whose days and hours they are', async () => {
    const { user } = page()
    await user.click(word(/^Period/))
    expect(await screen.findByText(/^Days and hours are those of your warehouse/)).toBeVisible()
  })

  it('refuses a period that ends before it starts', async () => {
    const { user } = page()
    await user.click(word(/^Period/))
    fireEvent.change(screen.getByLabelText('Last day'), { target: { value: '2026-01-01' } })
    expect(word('Show these days')).toBeDisabled()
  })
})

describe('UnitWord', () => {
  it('offers the units that make sense for the period', async () => {
    const { user, words } = openPage(<UnitWord />, AUTUMN)
    await user.click(word('Unit: week'))
    expect(options()).toEqual(['day', 'week', 'month'])
    await user.click(screen.getByRole('option', { name: 'month' }))
    expect(words().per).toBe('month')
  })
})

describe('EventWord', () => {
  it('offers every event, with its colour', async () => {
    const onChange = vi.fn()
    const { user } = openPage(
      <EventWord name="Step 1" value="Signed up" onChange={onChange} />,
      '/'
    )
    await user.click(word('Step 1: Signed up'))
    await user.click(await screen.findByRole('option', { name: 'Opened project' }))
    expect(onChange).toHaveBeenCalledWith('Opened project')
  })
})

describe('Ending', () => {
  const people = (property: string, rows: [string | null, number][]) => ({
    [`/api/pivot?${property}`]: {
      data: rows.map(([value, unique_users]) => ({ [property]: value, unique_users })),
    },
  })
  const COUNTRIES = people('country', [
    ['France', 1204],
    ['Germany', 860],
  ])
  const page = (address = AUTUMN, answers = {}) =>
    openPage(
      <Sentence>
        Events, <Ending />
      </Sentence>,
      address,
      { ...COUNTRIES, ...answers }
    )

  it('always says the first two filters, and asks', async () => {
    page()
    await screen.findByRole('button', { name: 'Country: all countries' })
    expect(sentence()).toBe('Events, between Sep 14 and Dec 13, in all countries, on all devices? ')
  })

  it('ends with the period when the warehouse has no filter', async () => {
    page(AUTUMN, { '/api/connections/one/filters': [], '/api/pivot/options': { dimensions: [] } })
    await waitFor(() => expect(sentence()).toBe('Events, between Sep 14 and Dec 13? '))
  })

  it('offers the values that are there, with the number of people', async () => {
    const { user, words, asked } = page(`${AUTUMN}&f_plan=Team`)
    await user.click(await screen.findByRole('button', { name: /^Country/ }))
    await screen.findByRole('option', { name: /France/ })
    expect(options()).toEqual(['all countries', 'France1,204 people', 'Germany860 people'])
    expect(asked('/api/pivot')[0]).toMatchObject({
      row_dimensions: 'country',
      start_date: '2026-09-14',
      filters: '{"plan":"Team"}',
      limit: '5000',
    })
    await user.click(screen.getByRole('option', { name: /France/ }))
    expect(words().f_country).toBe('France')
  })

  it('finds a value that few people have, and says how many there are', async () => {
    const companies = Array.from({ length: 440 }, (_, i): [string, number] => [`Company ${i}`, 440])
    const { user } = page(AUTUMN, people('country', [...companies, ['Électricité Moreau', 1]]))
    await user.click(await screen.findByRole('button', { name: /^Country/ }))
    expect(await screen.findByText('The first 100 of 441')).toBeVisible()
    await user.type(screen.getByRole('combobox'), 'electricite')
    expect(options()).toEqual(['Électricité Moreau1 person'])
  })

  it('takes any value when the list is cut, for those who have none too', async () => {
    const answer = Array.from({ length: 5000 }, (_, i): [string | null, number] => [
      i ? `Company ${i}` : null,
      9,
    ])
    const { user, words } = page(AUTUMN, people('country', answer))
    await user.click(await screen.findByRole('button', { name: /^Country/ }))
    expect(await screen.findByText('The first 100 of more than 4,999')).toBeVisible()
    await user.type(screen.getByRole('combobox'), 'Company 7421')
    await user.click(screen.getByRole('option', { name: /^Company 7421/ }))
    expect(words().f_country).toBe('Company 7421')
  })

  it('shows what each value looks like', async () => {
    const { user } = page()
    await user.click(await screen.findByRole('button', { name: /^Country/ }))
    await screen.findByRole('option', { name: /France/ })
    expect(iconsIn(screen.getByRole('listbox'))).toEqual(['fr', 'de'])
  })

  it('shows what the only country of the question looks like', async () => {
    page(`${AUTUMN}&f_country=France`)
    expect(iconsIn(await screen.findByRole('button', { name: 'Country: France' }))).toEqual(['fr'])
  })

  it('shows none for several countries', async () => {
    page(`${AUTUMN}&f_country=France|Germany`)
    const word = await screen.findByRole('button', { name: 'Country: France or Germany' })
    expect(iconsIn(word)).toEqual([])
  })

  it('counts one person, and not one people', async () => {
    const { user } = page(AUTUMN, people('country', [['Malta', 1]]))
    await user.click(await screen.findByRole('button', { name: /^Country/ }))
    expect(await screen.findByRole('option', { name: /Malta/ })).toHaveTextContent('1 person')
  })

  it('counts everybody again, whatever the condition was', async () => {
    const { user, asked } = page(`${AUTUMN}&f_country=France`)
    await user.click(await screen.findByRole('button', { name: 'Country: France' }))
    await screen.findByRole('option', { name: /Germany/ })
    expect(asked('/api/pivot')[0].filters).toBeUndefined()
  })

  it('keeps a value that nobody has in this period', async () => {
    const { user } = page(`${AUTUMN}&f_country=Peru`)
    await user.click(await screen.findByRole('button', { name: 'Country: Peru' }))
    await screen.findByRole('option', { name: /France/ })
    expect(options()).toContain('Peru')
  })

  it('takes several values', async () => {
    const { user, words } = page(`${AUTUMN}&f_country=France`)
    await user.click(await screen.findByRole('button', { name: 'Country: France' }))
    await user.click(await screen.findByTestId('box-Germany'))
    expect(words().f_country).toBe('France|Germany')
  })

  it('adds a condition: which property, then which value', async () => {
    const { user, words } = page(AUTUMN, people('plan', [['Team', 40]]))
    await screen.findByRole('button', { name: /^Country/ })
    await user.click(word('Add a condition'))
    const list = screen.getByRole('listbox')
    expect(within(list).queryByRole('option', { name: 'country' })).not.toBeInTheDocument()
    expect(list.querySelector('.lucide-user')).toBeInTheDocument()
    await user.click(within(list).getByRole('option', { name: 'plan' }))
    await user.click(await screen.findByRole('option', { name: /Team/ }))
    await waitFor(() => expect(words().f_plan).toBe('Team'))
    expect(sentence()).toBe(
      'Events, between Sep 14 and Dec 13, in all countries, on all devices, with plan Team? '
    )
  })

  describe('among some people', () => {
    const DEMO = [{ thread: [{ did: '/demo' }, { is: 'country', value: 'France' }] }]
    const AMONG = `${AUTUMN}&who=${encodeURIComponent(JSON.stringify(DEMO))}`
    const those = /^People: saw \/demo and were in France/

    it('says who they are, and only asks about them', async () => {
      const { asked, user } = page(AMONG)
      await screen.findByRole('button', { name: 'Country: all countries' })
      expect(sentence()).toBe(
        'Events, between Sep 14 and Dec 13, among those who saw /demo and were in France at any time, in all countries, on all devices? '
      )
      await user.click(word(/^Country/))
      await screen.findByRole('option', { name: /France/ })
      expect(JSON.parse(asked('/api/pivot')[0].people)).toEqual(DEMO)
    })

    it('goes back to their thread', async () => {
      const { user, words, path } = page(AMONG)
      await user.click(await screen.findByRole('button', { name: those }))
      await user.click(screen.getByRole('option', { name: 'Open their thread' }))
      expect(path()).toBe('/thread')
      expect(JSON.parse(words().thread)).toEqual(DEMO[0].thread)
      expect(words()).toMatchObject({ period: 'all' })
      expect(words()).not.toHaveProperty('who')
    })

    it('goes back to everybody', async () => {
      const { user, words, path } = page(AMONG)
      await user.click(await screen.findByRole('button', { name: those }))
      await user.click(word('Everybody again'))
      expect(path()).toBe('/trends')
      expect(words()).toMatchObject({ from: '2026-09-14' })
      expect(words()).not.toHaveProperty('who')
    })
  })

  it('takes away a condition that was added', async () => {
    const { user, words } = page(`${AUTUMN}&f_plan=Team`, people('plan', [['Team', 40]]))
    await user.click(await screen.findByRole('button', { name: 'Plan: Team' }))
    await user.click(word('Remove this condition'))
    expect(words().f_plan).toBeUndefined()
  })

  it('takes away a condition on a property that the setup has lost', async () => {
    const gone = () => Response.json({ detail: "Unknown property: 'team_size'" }, { status: 400 })
    const { user, words } = page(`${AUTUMN}&f_team_size=12`, { '/api/pivot?team_size': gone })
    await user.click(await screen.findByRole('button', { name: 'Team size: 12' }))
    await user.click(word('Remove this condition'))
    expect(words().f_team_size).toBeUndefined()
  })
})
