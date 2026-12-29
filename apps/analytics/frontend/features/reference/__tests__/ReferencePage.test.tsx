import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { openPage } from '@/test/app'
import type { ApiParameter, ApiRoute, Reference, Schema } from '@/types'
import { ReferencePage } from '../ReferencePage'

const text = (more?: Schema): Schema => ({ type: 'string', ...more })
const maybe = (more?: Schema): Schema => ({ anyOf: [text(), { type: 'null' }], ...more })
const query = (name: string, schema: Schema, required = false): ApiParameter => ({
  name,
  in: 'query',
  required,
  schema,
  description: `What \`${name}\` is`,
})
const answers = (schema: Schema): ApiRoute['responses'] => ({
  '200': { content: { 'application/json': { schema } } },
})
const SCOPE = ['start_date', 'end_date', 'filters', 'people', 'connection_id']

/** Some addresses, as the server describes them. */
const REFERENCE: Reference = {
  info: { description: 'The questions of the interface.\n\n- `sql` is the query.' },
  tags: [
    { name: 'Audience', description: '' },
    { name: 'Setup', description: '' },
  ],
  paths: {
    '/api/connections/': {
      get: {
        tags: ['Setup'],
        summary: 'The connections',
        description: 'The databases that it can ask.',
        responses: answers({ items: { $ref: '#/components/schemas/Connection' } }),
      },
      post: {
        tags: ['Setup'],
        summary: 'Add a connection',
        description: 'A database to ask.',
        requestBody: {
          content: {
            'application/json': {
              schema: {
                properties: { name: text({ description: 'Its name' }), secure: {} },
                examples: [{ secure: true, name: 'Shop' }],
              },
            },
          },
        },
        responses: answers({ $ref: '#/components/schemas/Connection' }),
      },
    },
    '/api/connections/{conn_id}/tables': {
      get: {
        tags: ['Setup'],
        summary: 'The tables',
        description: 'All of them.',
        parameters: [{ name: 'conn_id', in: 'path', required: true, schema: text() }],
        responses: answers({ properties: { tables: { items: text() } } }),
      },
    },
    '/api/connections/{conn_id}/columns': {
      get: {
        tags: ['Setup'],
        summary: 'The columns of a table',
        description: 'And what is in them.',
        parameters: [
          { name: 'conn_id', in: 'path', required: true, schema: text() },
          query('table', text(), true),
        ],
        responses: answers({ properties: { columns: { items: text() } } }),
      },
    },
    '/api/connections/{conn_id}': {
      delete: {
        tags: ['Setup'],
        summary: 'Forget a connection',
        description: 'With its setup.',
        parameters: [{ name: 'conn_id', in: 'path', required: true, schema: text() }],
        responses: { '204': {} },
      },
    },
    '/api/analyses/sources': {
      get: {
        tags: ['Audience'],
        summary: 'Sources',
        description: 'Where do people come from, by `by`?',
        parameters: [
          ...SCOPE.map((name) => query(name, maybe())),
          query('by', text({ format: 'property' }), true),
          query('event', text({ format: 'event' }), true),
          query('top', { anyOf: [{ type: 'integer', minimum: 1, maximum: 50 }], default: 10 }),
          query('offset', { type: 'integer', default: 0 }),
        ],
        responses: answers({ anyOf: [{ $ref: '#/components/schemas/Answer' }, { type: 'null' }] }),
      },
    },
  },
  components: {
    schemas: {
      Connection: { properties: { id: text({ description: 'Its `connection_id`' }) } },
      Answer: {
        properties: {
          title: text({ description: 'The answer in one sentence' }),
          rows: { items: { items: {} }, description: 'The numbers' },
          error: text({ description: 'Why there is none' }),
        },
      },
    },
  },
}

const SOURCES = '/reference/api/analyses/sources?from=2026-12-01&to=2026-12-20'
const open = (address: string, more = {}) =>
  openPage(<ReferencePage />, address, {
    '/openapi.json': REFERENCE,
    '/api/analyses/sources': { title: 'Most come from FR', rows: [['FR', 12]] },
    ...more,
  })
const block = (name: string) => screen.findByRole('region', { name })

describe('the page of the API', () => {
  it('writes a whole question, and shows what the server answers to it', async () => {
    const { asked } = open(SOURCES)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'GET /api/analyses/sources'
    )
    const answer = await block('What it answers')
    expect(answer).toHaveTextContent('"title": "Most come from FR"')
    expect(answer).toHaveTextContent('["FR", 12]')
    expect(within(answer).getByText('The answer in one sentence')).toBeInTheDocument()
    expect(asked('/api/analyses/sources')[0]).toEqual({
      by: 'country',
      event: 'Upgraded plan',
      connection_id: 'one',
      start_date: '2026-12-01',
      end_date: '2026-12-20',
    })
    const code = await block('The question in curl')
    expect(code.textContent).toBe(
      [
        "curl -G 'http://localhost:3000/api/analyses/sources' \\",
        "  --data-urlencode 'by=country' \\",
        "  --data-urlencode 'event=Upgraded plan' \\",
        "  --data-urlencode 'connection_id=one' \\",
        "  --data-urlencode 'start_date=2026-12-01' \\",
        "  --data-urlencode 'end_date=2026-12-20'",
      ].join('\n')
    )
  })

  it('says what an answer can also have', async () => {
    open(SOURCES)
    await block('What it answers')
    expect(screen.getByText('It can also have:')).toBeInTheDocument()
    expect(screen.getByText('Why there is none')).toBeInTheDocument()
  })

  it('asks again with another word, and with a condition of the page', async () => {
    const { user, asked, words } = open(SOURCES)
    await block('What it answers')
    await user.click(screen.getByRole('button', { name: 'event: Upgraded plan' }))
    await user.click(await screen.findByRole('option', { name: 'Signed up' }))
    await waitFor(() => expect(asked('/api/analyses/sources')[0].event).toBe('Signed up'))
    expect(words().event).toBe('Signed up')

    await user.type(screen.getByRole('textbox', { name: 'top' }), '5{Enter}')
    await waitFor(() => expect(asked('/api/analyses/sources')[0].top).toBe('5'))
    expect(await block('The question in curl')).toHaveTextContent("'top=5'")
  })

  it('says how far a number can go, and what it is when nobody says it', async () => {
    open(SOURCES)
    const top = await screen.findByRole('textbox', { name: 'top' })
    expect(top).toHaveAccessibleDescription('1 to 50')
    expect(top).toHaveAttribute('placeholder', '10')
    expect(screen.getByRole('textbox', { name: 'offset' })).toHaveAttribute('placeholder', '0')
  })

  it('leaves the keyboard where it is', async () => {
    const { user, words } = open(SOURCES)
    const top = await screen.findByRole('textbox', { name: 'top' })
    await user.type(top, '5{Enter}')
    await waitFor(() => expect(words().top).toBe('5'))
    expect(top).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Setup' }))
    const link = screen.getByRole('link', { name: 'The tables' })
    await user.click(link)
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(link).toHaveFocus()
  })

  it('writes the conditions of the page as the server wants them', async () => {
    open(`${SOURCES}&f_country=FR`)
    const code = await block('The question in curl')
    await waitFor(() => expect(code).toHaveTextContent(`'filters={"country":"FR"}'`))
  })

  it('says the same thing in another language', async () => {
    const { user } = open(SOURCES)
    await user.click(await screen.findByRole('radio', { name: 'Python' }))
    expect(await block('The question in Python')).toHaveTextContent('answer = requests.get(')
  })

  it('goes to another address without the words of this one', async () => {
    const { user, path, words } = open(`${SOURCES}&event=Signed+up`)
    await user.click(await screen.findByRole('button', { name: 'Address: sources' }))
    await user.click(await screen.findByRole('option', { name: 'The connections' }))
    expect(path()).toBe('/reference/api/connections/')
    expect(words()).not.toHaveProperty('event')
    expect(await block('What it answers')).toHaveTextContent('"id": "one"')
    expect(screen.queryByRole('button', { name: /Period/ })).toBeNull()
  })

  it('puts the connection of the page in the address of its tables', async () => {
    const tables = { tables: ['events'] }
    open('/reference/api/connections/{conn_id}/tables', { '/api/connections/one/tables': tables })
    expect(await block('What it answers')).toHaveTextContent('"tables": ["events"]')
    expect(await block('The question in curl')).toHaveTextContent('/api/connections/one/tables')
  })

  it('says which word it has not found', async () => {
    open('/reference/api/connections/{conn_id}/columns')
    expect(await screen.findByText(/It answers once it has/)).toHaveTextContent(
      'It answers once it has a table.'
    )
  })

  it('shows an answer that is nothing', async () => {
    open(SOURCES, { '/api/analyses/sources': () => null })
    expect(await block('What it answers')).toHaveTextContent('null')
  })

  it('shows what another server answers in the place of ours', async () => {
    const page = () => new Response('<h1>Bad gateway</h1>', { status: 502 })
    open(SOURCES, { '/api/analyses/sources': page })
    expect(await screen.findByRole('heading', { name: 'It answers 502' })).toBeInTheDocument()
    expect(await block('What it answers')).toHaveTextContent('<h1>Bad gateway</h1>')
  })

  it('shows an error as a program receives it', async () => {
    const refused = Response.json({ detail: 'A unit is day, week or month' }, { status: 400 })
    open(SOURCES, { '/api/analyses/sources': () => refused })
    expect(await screen.findByRole('heading', { name: 'It answers 400' })).toBeInTheDocument()
    expect(await block('What it answers')).toHaveTextContent('A unit is day, week or month')
  })

  it('only shows what would change something', async () => {
    const { sent } = open('/reference/api/connections/?method=POST')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'POST /api/connections/'
    )
    // In the order of its fields, whatever the one of the example.
    expect(await block('What it sends')).toHaveTextContent(
      '{"name": "Shop",Its name"secure": true}'
    )
    expect(await block('What comes back')).toHaveTextContent('"id": "…"')
    expect(sent('/api/connections')).toEqual([])
  })

  it('does not write what would remove the connection of the page', async () => {
    open('/reference/api/connections/{conn_id}?method=DELETE')
    expect(await block('The question in curl')).toHaveTextContent(
      "curl -X DELETE 'http://localhost:3000/api/connections/{conn_id}'"
    )
    expect(screen.getByRole('region', { name: 'What it takes' })).toHaveTextContent(
      'conn_idyours to write'
    )
  })

  it('lists every address under its section, and opens the one of this page', async () => {
    open(SOURCES)
    const list = within(await screen.findByRole('navigation', { name: 'Addresses' }))
    expect(list.getByRole('link', { name: 'Sources' })).toHaveAttribute('aria-current', 'page')
    expect(list.queryByRole('link', { name: 'The tables' })).toBeNull()
    expect(list.getByRole('button', { name: 'Setup' })).toHaveAttribute('aria-expanded', 'false')
  })
})
