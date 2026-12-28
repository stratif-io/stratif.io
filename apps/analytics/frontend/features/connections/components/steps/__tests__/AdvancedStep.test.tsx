import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { openPage, type Answer } from '@/test/app'
import { useSchemaForm } from '../../../hooks/useSchemaForm'
import { AdvancedStep } from '../AdvancedStep'

afterEach(() => vi.useRealTimers())

const SCHEMA = '/api/connections/shop/schema'

function Step({ onDone }: { onDone: () => void }) {
  return <AdvancedStep settings={useSchemaForm('shop')} onDone={onDone} />
}

async function open(answers?: Record<string, Answer>) {
  const onDone = vi.fn()
  const page = openPage(<Step onDone={onDone} />, '/connections', {
    [SCHEMA]: { events_table: 'events', session_timeout_minutes: 45, query_timeout_seconds: 90 },
    '/api/connections/shop/filters': { filter_fields: [] },
    ...answers,
  })
  await waitFor(() => expect(field(/visit timeout/i)).toHaveValue(45))
  return { ...page, onDone, saved: () => page.sent(SCHEMA) }
}

const field = (label: RegExp) => screen.getByLabelText(label)

it('shows the settings, with the usual ones for what was never set', async () => {
  await open()
  const fields = screen.getAllByRole('spinbutton') as HTMLInputElement[]
  expect(fields.map(({ id, value }) => [id, value])).toEqual([
    ['session-timeout', '45'],
    ['resurrection-window', '30'],
    ['power-user-threshold', '4'],
    ['query-timeout', '90'],
    ['max-concurrent-queries', '5'],
  ])
})

it('saves a change by itself, and says so', async () => {
  const { user, saved } = await open()
  await user.clear(field(/max concurrent queries/i))
  await user.type(field(/max concurrent queries/i), '3')
  await waitFor(() =>
    expect(saved()).toEqual([
      expect.objectContaining({ max_concurrent_queries: 3, session_timeout_minutes: 45 }),
    ])
  )
  expect(await screen.findByTestId('save-status')).toHaveTextContent('Saved')
})

it('refuses what the server would not accept, and says what it takes', async () => {
  const { user, close, saved } = await open()
  const timeout = field(/query timeout/i)
  await user.clear(timeout)
  expect(timeout).toBeInvalid()
  await user.type(timeout, '900')
  expect(timeout).toHaveAccessibleDescription(/From 1 to 600\./)
  await user.tab()
  expect(timeout).toHaveValue(90)
  expect(timeout).toBeValid()
  close()
  expect(saved()).toEqual([])
})

it('says what each setting really does', async () => {
  await open()
  const help = screen
    .getAllByRole('spinbutton')
    .map((field) => document.getElementById(field.getAttribute('aria-describedby')!)?.textContent)
  expect(help).toEqual([
    'A visit ends when nothing happens for longer than this.',
    'On the overview, “Back after a break” counts the people who did nothing in this many days before the period. In Loyalty, people are gone after them.',
    'On how many different days of the period people must come to be power users.',
    'How long the overview waits for an answer.',
    'How many queries one open tab sends to your warehouse at once.',
  ])
})

it('is done', async () => {
  const { user, onDone } = await open()
  await user.click(screen.getByRole('button', { name: /^done/i }))
  expect(onDone).toHaveBeenCalled()
})
