import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { ConnectionSetupLayout } from '../ConnectionSetupLayout'

function open(props: Partial<ComponentProps<typeof ConnectionSetupLayout>> = {}) {
  const onStep = vi.fn()
  render(
    <MemoryRouter>
      <ConnectionSetupLayout title="Shop" step="credentials" onStep={onStep} {...props}>
        <p>The fields</p>
      </ConnectionSetupLayout>
    </MemoryRouter>
  )
  return { onStep, step: (id: string) => screen.getByTestId(`step-nav-${id}`) }
}

it('shows the title, the four steps and what is inside', () => {
  open()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Shop')
  expect(screen.getAllByRole('button').map((step) => step.textContent)).toEqual([
    '1Credentials',
    '2Events',
    '3Field map',
    '4Advanced',
  ])
  expect(screen.getByText('The fields')).toBeInTheDocument()
})

it('marks the step that is open', () => {
  const { step } = open({ step: 'events' })
  expect(step('events')).toHaveAttribute('data-active', 'true')
  expect(step('events')).toHaveAttribute('aria-current', 'step')
  expect(step('credentials')).toHaveAttribute('data-active', 'false')
  expect(step('credentials')).not.toHaveAttribute('aria-current')
})

it('marks the steps that are done', () => {
  const { step } = open({ done: ['credentials'] })
  expect(step('credentials')).toHaveAttribute('data-completed', 'true')
  expect(step('credentials')).toHaveAccessibleName('Credentials, done')
  expect(step('events')).toHaveAttribute('data-completed', 'false')
})

it('opens a step', async () => {
  const { onStep, step } = open()
  await userEvent.click(step('advanced'))
  expect(onStep).toHaveBeenCalledWith('advanced')
})

it('opens no step of a connection that is not created', () => {
  const { step } = open({ onStep: undefined })
  expect(step('credentials')).toBeEnabled()
  expect(step('events')).toBeDisabled()
})

it('names the table of the events', () => {
  open({ table: 'public.events' })
  expect(screen.getByText('public.events')).toBeInTheDocument()
})

it.each([
  ['testing', 'Testing…'],
  ['connected', 'Connected'],
  ['failed', 'Failed'],
] as const)('says when the connection is %s', (status, words) => {
  open({ engine: 'PostgreSQL', status })
  expect(screen.getByText('PostgreSQL')).toBeInTheDocument()
  expect(screen.getByTestId('conn-status')).toHaveTextContent(words)
})
