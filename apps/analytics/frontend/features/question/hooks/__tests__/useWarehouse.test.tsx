import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openPage } from '@/test/app'
import { EVENT, useEarlier, useEvents, usePaint, useProperties } from '../useWarehouse'

const AUTUMN = '/trends?from=2026-09-14&to=2026-12-13'

function Probe({ of: read }: { of: () => unknown }) {
  return <output>{JSON.stringify(read())}</output>
}
const said = (words: string) => screen.findByText((text) => text.includes(words))

afterEach(() => vi.useRealTimers())

describe('what we know of a warehouse', () => {
  it('ranks its events, the most common first', async () => {
    openPage(<Probe of={() => useEvents().data} />, AUTUMN)
    expect(JSON.parse((await said('Signed up')).textContent!)[0]).toEqual({
      name: 'Completed task',
      events: 1000,
      people: 90,
    })
  })

  it('ranks the events of an old export too', async () => {
    const old = [{ event_name: 'Boarded', count_events: 3, unique_users: 2 }]
    openPage(<Probe of={() => useEvents().data} />, AUTUMN, {
      '/api/pivot?event_name': (asked) => ({ data: asked.has('start_date') ? [] : old }),
    })
    expect(await said('Boarded')).toBeInTheDocument()
  })

  it('gives the most common event the same colour on every page', async () => {
    openPage(<Probe of={() => usePaint(EVENT)('Completed task')} />, AUTUMN)
    expect(await said('--value-1')).toBeInTheDocument()
  })

  it('ranks other values by people: a robot can send more events than a country', async () => {
    const country = { name: 'country', label: 'country', category: 'geography' }
    openPage(<Probe of={() => usePaint(country)('France')} />, AUTUMN, {
      '/api/pivot?country': {
        data: [
          { country: 'PY', count_events: 1000, unique_users: 2 },
          { country: 'FR', count_events: 100, unique_users: 50 },
        ],
      },
    })
    expect(await said('--value-1')).toBeInTheDocument()
  })

  it('gives a browser the colour of its logo, whatever its rank', async () => {
    const browser = { name: 'browser', label: 'browser', category: 'device' }
    openPage(<Probe of={() => usePaint(browser)('Firefox')} />, AUTUMN, {
      '/api/pivot?browser': {
        data: [{ browser: 'firefox', count_events: 100, unique_users: 50 }],
      },
    })
    expect(await said('--brand-orange')).toBeInTheDocument()
  })

  it('knows its properties, not those of a condition, and the names of its filters', async () => {
    openPage(<Probe of={useProperties} />, `${AUTUMN}&f_team_size=12`)
    expect(JSON.parse((await said('"filter":1')).textContent!)).toEqual([
      { name: 'event_name', label: 'event', category: 'event' },
      { name: 'user_id', label: 'person', category: 'user' },
      { name: 'country', label: 'country', category: 'geography', filter: 0 },
      { name: 'device_type', label: 'device', category: 'device', filter: 1 },
      { name: 'plan', label: 'plan', category: 'other' },
    ])
  })
})

describe('useEarlier', () => {
  const start = (first: string) => ({
    '/api/pivot?date': { data: [{ date: first, count_events: 10 }] },
  })

  it('gives the period before when the warehouse goes that far', async () => {
    openPage(<Probe of={useEarlier} />, AUTUMN, start('2026-06-15'))
    expect(await said('"end_date":"2026-09-13"')).toBeInTheDocument()
  })

  it('has nothing to compare with when the first events came later', async () => {
    openPage(<Probe of={useEarlier} />, AUTUMN, start('2026-06-16'))
    expect(await said('{"isLoading":false,"asked":null}')).toBeInTheDocument()
  })
})
