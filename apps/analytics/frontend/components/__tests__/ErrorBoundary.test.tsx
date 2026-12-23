import { copyText } from '@stratif-io/design-system'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../ErrorBoundary'

vi.mock('@stratif-io/design-system', async (original) => ({
  ...(await original<typeof import('@stratif-io/design-system')>()),
  copyText: vi.fn(async () => {}),
}))

function Broken(): never {
  throw new Error('No rows')
}

it('gives the details of a crash, for whoever can repair it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<ErrorBoundary children={<Broken />} />)
  await userEvent.click(screen.getByRole('button', { name: 'Copy the details' }))
  expect(copyText).toHaveBeenCalledWith(expect.stringMatching(/^Error: No rows\n\s+at Broken/))
})
