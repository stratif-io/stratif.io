import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnalyticsProvider } from '@/lib/analytics'
import { downloadXlsx } from '@/lib/download-xlsx'
import { iconsIn, openPage, type Answer } from '@/test/app'
import { EventsPage } from '../EventsPage'

vi.mock('@/lib/download-xlsx')

const AUTUMN = '/events?from=2026-09-14&to=2026-12-13&per=week'

/** 120 events, one per minute. "Signed up" by zoe is the last one. */
const events = (asked: URLSearchParams) => {
  const [limit, offset] = [Number(asked.get('limit')), Number(asked.get('offset'))]
  const all = Array.from({ length: 120 }, (_, i) => ({
    user_id: i ? `person ${i}` : 'zoe',
    event_name: i ? 'Completed task' : 'Signed up',
    timestamp: `2026-12-13T${String(23 - Math.floor(i / 60)).padStart(2, '0')}:${String(59 - (i % 60)).padStart(2, '0')}:07`,
    properties: { country: 'FR', device_type: 'Mobile', plan: i ? 'Free' : 'Team, "yearly"' },
  }))
  return {
    sql: ['SELECT COUNT(*) FROM events', `SELECT * FROM events OFFSET ${offset}`],
    total: all.length,
    limit,
    offset,
    data: all.slice(offset, offset + limit),
  }
}
const track = vi.fn()
const page = (address = AUTUMN, answers: Record<string, Answer> = {}) =>
  openPage(
    <AnalyticsProvider adapter={{ track, page: vi.fn() }}>
      <EventsPage />
    </AnalyticsProvider>,
    address,
    { '/api/raw/events': events, ...answers }
  )
const table = async () => within(await screen.findByRole('table'))
const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent)
const sentence = () => document.querySelector('p')!.textContent
const button = (name: string | RegExp) => screen.findByRole('button', { name })

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('Events', () => {
  it('asks for the last events, and answers', async () => {
    page()
    expect(
      await screen.findByText('The last one: zoe did “Signed up” on Dec 13 at 23:59.')
    ).toBeVisible()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('120 events')
    expect(sentence()).toBe(
      'What were the last events between Sep 14 and Dec 13, in all countries, on all devices? '
    )
  })

  it('asks the server once, for the fifty last ones', async () => {
    const { asked } = page()
    await table()
    expect(asked('/api/raw/events')).toEqual([
      {
        connection_id: 'one',
        start_date: '2026-09-14',
        end_date: '2026-12-13',
        sort_field: 'timestamp',
        sort_order: 'desc',
        limit: '50',
      },
    ])
  })

  it('has a row for each, with some of their properties', async () => {
    page()
    const { getAllByRole } = await table()
    const [head, first] = getAllByRole('row')
    expect(texts(within(head).getAllByRole('columnheader'))).toEqual([
      'timestamp',
      'event_name',
      'user_id',
      'country',
      'device_type',
      'plan',
    ])
    expect(texts(within(first).getAllByRole('cell'))).toEqual([
      'Dec 13, 23:59:07',
      'Signed up',
      'zoe',
      'FR',
      'Mobile',
      'Team, "yearly"',
    ])
  })

  it('shows the flag of a country', async () => {
    page()
    const [, first] = (await table()).getAllByRole('row')
    expect(iconsIn(first)).toEqual(['fr'])
  })

  it('leads to a person, with the same question about when and where', async () => {
    page(`${AUTUMN}&f_country=FR`)
    const person = (await table()).getByRole('link', { name: 'zoe' })
    const { pathname, searchParams } = new URL(person.getAttribute('href')!, 'http://localhost')
    expect([pathname, Object.fromEntries(searchParams)]).toEqual([
      '/people',
      {
        person: 'zoe',
        conn: 'one',
        from: '2026-09-14',
        to: '2026-12-13',
        per: 'week',
        f_country: 'FR',
      },
    ])
  })

  it('goes on with the same events over time', async () => {
    const { user, path, words } = page()
    await user.click(await button('See them week by week'))
    expect([path(), words()]).toEqual([
      '/trends',
      { conn: 'one', from: '2026-09-14', to: '2026-12-13', per: 'week' },
    ])
  })

  it('says it when nothing matches', async () => {
    page(AUTUMN, { '/api/raw/events': { total: 0, data: [], sql: [] } })
    expect(await screen.findByRole('heading', { name: 'Nothing happened here' })).toBeVisible()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument()
  })
})

describe('which events', () => {
  it('can be one of them, or several', async () => {
    const { user, words } = page()
    await user.click(await button('Event: events'))
    await user.click(await screen.findByTestId('box-Signed up'))
    expect(sentence()).toContain('What were the last Signed up events between Sep 14')
    await user.click(screen.getByTestId('box-Upgraded plan'))
    expect(sentence()).toContain('What were the last Signed up or Upgraded plan events between')
    expect(words().f_event_name).toBe('Signed up|Upgraded plan')
  })

  it('are counted when there are many', async () => {
    page(`${AUTUMN}&f_event_name=Signed up|Upgraded plan|Completed task`)
    await table()
    expect(sentence()).toContain('What were the last Signed up or 2 other events between')
  })
})

describe('the order', () => {
  const asHeard = async () =>
    (await table())
      .getAllByRole('columnheader')
      .slice(0, 3)
      .map((head) => head.getAttribute('aria-sort'))

  it('is the last first, until somebody clicks on a column', async () => {
    const { user, words, asked } = page()
    expect(await asHeard()).toEqual(['descending', 'none', 'none'])
    await user.click(await button('user_id'))
    expect([words().sort, await asHeard()]).toEqual(['user_id', ['none', 'none', 'ascending']])
    await user.click(await button('user_id'))
    expect([words().sort, await asHeard()]).toEqual(['-user_id', ['none', 'none', 'descending']])
    expect(asked('/api/raw/events')[0]).toMatchObject({ sort_field: 'user_id', sort_order: 'desc' })
  })

  it('does not change which event came last', async () => {
    page(`${AUTUMN}&sort=user_id`, {
      '/api/raw/events': (asked) =>
        asked.get('sort_field') === 'user_id' ? { total: 120, data: [] } : events(asked),
    })
    expect(await screen.findByText(/The last one: zoe did/)).toBeVisible()
  })
})

describe('the pages', () => {
  it('turn, fifty events at a time', async () => {
    const { user, asked } = page()
    expect(await screen.findByText('1–50 of 120')).toBeVisible()
    await user.click(await button('Next page'))
    expect(await (await table()).findByRole('link', { name: 'person 50' })).toBeVisible()
    expect(screen.getByText('51–100 of 120')).toBeVisible()
    expect(asked('/api/raw/events')[0]).toMatchObject({ limit: '50', offset: '50' })
  })

  it('start again with another question', async () => {
    const { user } = page()
    await user.click(await button('Last page'))
    expect(await screen.findByText('101–120 of 120')).toBeVisible()
    await user.click(await button('event_name'))
    expect(await screen.findByText('1–50 of 120')).toBeVisible()
  })

  it('wait where they are while the page shows the SQL', async () => {
    const { user } = page()
    await user.click(await button('Next page'))
    await screen.findByText('51–100 of 120')
    await user.click(screen.getByRole('radio', { name: 'SQL' }))
    await vi.waitFor(() => expect(document.querySelector('pre')).toHaveTextContent(/OFFSET 50/))
    await user.click(screen.getByRole('radio', { name: 'Table' }))
    expect(screen.getByText('51–100 of 120')).toBeVisible()
  })
})

describe('the columns', () => {
  const heads = async () => texts((await table()).getAllByRole('columnheader'))

  it('come and go, and stay as they are the next time', async () => {
    const { user, close } = page()
    await user.click(await button('Columns'))
    await user.click(screen.getByRole('checkbox', { name: 'country' }))
    await user.click(screen.getByRole('checkbox', { name: 'device_type' }))
    expect(await heads()).toEqual(['timestamp', 'event_name', 'user_id', 'plan'])
    close()
    page()
    expect(await heads()).toEqual(['timestamp', 'event_name', 'user_id', 'plan'])
  })

  it('can be searched when there are many', async () => {
    const dimensions = Array.from({ length: 20 }, (_, i) => ({ value: `tag_${i}`, label: 'Tag' }))
    const { user } = page(AUTUMN, {
      '/api/pivot/options': { dimensions, measures: [], numeric_dimensions: [] },
    })
    await user.click(await button('Columns'))
    await user.type(screen.getByRole('searchbox', { name: 'Find a column' }), 'G_1')
    expect(screen.getAllByRole('checkbox')).toHaveLength(11)
  })

  it('are those of each connection', async () => {
    localStorage.setItem('stratifio_events_columns_two', '["event_name"]')
    page()
    expect((await heads()).length).toBe(6)
  })
})

describe('the download', () => {
  it('has a thousand events, in the order and with the columns of the page', async () => {
    const save = vi.fn((_file: Blob) => 'blob:events')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: save, revokeObjectURL: vi.fn() }))
    const { user, asked } = page(`${AUTUMN}&sort=event_name`)
    await user.click(await button('Download'))
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    const lines = (await save.mock.calls[0][0].text()).split('\n')
    expect([lines.length, lines[0], lines[1]]).toEqual([
      121,
      'timestamp,event_name,user_id,country,device_type,plan',
      '2026-12-13T23:59:07,Signed up,zoe,FR,Mobile,"Team, ""yearly"""',
    ])
    expect(asked('/api/raw/events')[0]).toMatchObject({ limit: '1000', sort_field: 'event_name' })
    expect(track).toHaveBeenCalledWith('export_triggered', { format: 'csv' })
  })

  it('can be an Excel file', async () => {
    const { user } = page()
    await user.click(await button('Download'))
    await user.click(screen.getByRole('menuitem', { name: 'Excel' }))
    await vi.waitFor(() => expect(downloadXlsx).toHaveBeenCalled())
    const [file, , rows] = vi.mocked(downloadXlsx).mock.calls[0]
    expect([file, rows.length, rows[1]]).toEqual([
      'events.xlsx',
      121,
      ['2026-12-13T23:59:07', 'Signed up', 'zoe', 'FR', 'Mobile', 'Team, "yearly"'],
    ])
    expect(track).toHaveBeenCalledWith('export_triggered', { format: 'xlsx' })
  })
})
