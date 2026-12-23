import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FieldRow } from '../FieldRow'

const base = {
  testId: 'field-row-userIdField',
  label: 'User ID',
  required: true,
  value: '',
  pending: undefined,
  colNames: ['user_id', 'uid'],
  filterEnabled: false,
  onFilterToggle: vi.fn(),
  onAccept: vi.fn(),
  onReject: vi.fn(),
  onChange: vi.fn(),
}

describe('FieldRow', () => {
  it('renders the label', () => {
    render(<FieldRow {...base} value="user_id" />)
    expect(screen.getByText('User ID')).toBeInTheDocument()
  })

  it.each([
    ['required and empty', {}, 'required · missing'],
    ['mapped', { value: 'user_id' }, 'mapped'],
    ['optional and empty', { required: false }, 'optional'],
  ])('says when a field is %s', (_, props, words) => {
    render(<FieldRow {...base} {...props} />)
    expect(screen.getByRole('button', { name: /^User ID:/ })).toHaveAccessibleDescription(words)
    expect(screen.getByTestId('field-row-userIdField')).not.toHaveAttribute('data-suggested')
  })

  it('shows the column that is suggested, and that it waits for an answer', () => {
    render(
      <FieldRow
        {...base}
        pending={{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }}
      />
    )
    expect(screen.getByTestId('field-row-userIdField')).toHaveAttribute('data-suggested', 'true')
    expect(screen.getByText('uid')).toBeInTheDocument()
    expect(screen.getByText('suggestion pending')).toBeInTheDocument()
  })

  it('calls onAccept when ✓ clicked on pending row', async () => {
    const onAccept = vi.fn()
    render(
      <FieldRow
        {...base}
        onAccept={onAccept}
        pending={{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }}
      />
    )
    await userEvent.click(screen.getByTestId('accept-userIdField'))
    expect(onAccept).toHaveBeenCalled()
  })

  it('calls onReject when ✕ clicked on pending row', async () => {
    const onReject = vi.fn()
    render(
      <FieldRow
        {...base}
        onReject={onReject}
        pending={{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }}
      />
    )
    await userEvent.click(screen.getByTestId('reject-userIdField'))
    expect(onReject).toHaveBeenCalled()
  })

  it('names its list after the field', () => {
    render(<FieldRow {...base} value="user_id" />)
    expect(screen.getByRole('button', { name: 'User ID: user_id' })).toBeInTheDocument()
  })

  it('has a filter that is on or off, and none without a column', () => {
    const filter = () => screen.getByRole('switch', { name: 'Filter on User ID' })
    const { rerender } = render(<FieldRow {...base} value="user_id" filterEnabled />)
    expect(filter()).toBeChecked()
    rerender(<FieldRow {...base} value="user_id" />)
    expect(filter()).not.toBeChecked()
    rerender(<FieldRow {...base} />)
    expect(filter()).toBeDisabled()
  })

  it('shows clear button when onClear provided and value set', () => {
    const onClear = vi.fn()
    render(<FieldRow {...base} value="user_id" onClear={onClear} />)
    expect(screen.getByLabelText(/clear user id/i)).toBeInTheDocument()
  })
})
