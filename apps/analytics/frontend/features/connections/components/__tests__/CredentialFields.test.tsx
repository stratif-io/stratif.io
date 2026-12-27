import { useState } from 'react'
import { expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DbType } from '@/types'
import type { Saved, Typed } from '../../credentials'
import { CredentialFields } from '../CredentialFields'

let typed: Typed

function Form({ dbType, saved }: { dbType: DbType; saved?: Saved }) {
  const [all, setAll] = useState<Typed>({})
  typed = all
  return (
    <CredentialFields
      dbType={dbType}
      saved={saved}
      typed={all}
      onType={(name, value) => setAll({ ...all, [name]: value })}
    />
  )
}

it('shows what is saved, until something else is typed', async () => {
  render(<Form dbType="postgresql" saved={{ host: 'old.example.com', port: 6543 }} />)
  expect(screen.getByLabelText('Port')).toHaveValue(6543)
  const host = screen.getByLabelText('Host')
  expect(host).toHaveValue('old.example.com')
  await userEvent.clear(host)
  await userEvent.type(host, 'new.example.com')
  expect(host).toHaveValue('new.example.com')
  expect(typed).toEqual({ host: 'new.example.com' })
})

it('finds the file of a DuckDB database, on the disk or on S3', () => {
  render(<Form dbType="duckdb" saved={{ file_path: null, s3_path: 's3://bucket/shop.duckdb' }} />)
  expect(screen.getByLabelText('File path or S3 path')).toHaveValue('s3://bucket/shop.duckdb')
})

it.each([
  ['a secret that the server keeps to itself', { password: null }, 'Leave blank to keep it'],
  ['a secret that nobody gave yet', undefined, '••••••••'],
])('leaves the field empty for %s', (_, saved, placeholder) => {
  render(<Form dbType="postgresql" saved={saved} />)
  expect(screen.getByLabelText('Password')).toHaveValue('')
  expect(screen.getByLabelText('Password')).toHaveAttribute('placeholder', placeholder)
})

const ADVICE = /an account that can only read/

it.each<DbType>(['postgresql', 'clickhouse', 'snowflake', 'databricks'])(
  'advises an account that can only read, for %s',
  (dbType) => {
    render(<Form dbType={dbType} />)
    expect(screen.getByText(ADVICE)).toBeVisible()
  }
)

it('has no advice about accounts for a file, which has none', () => {
  render(<Form dbType="sqlite" />)
  expect(screen.queryByText(ADVICE)).not.toBeInTheDocument()
})

it('does not suggest the account that can do everything', () => {
  render(<Form dbType="postgresql" />)
  expect(screen.getByLabelText('User')).toHaveAttribute('placeholder', 'stratifio_reader')
})

it('hides a secret while it is typed, and shows it on demand', async () => {
  render(<Form dbType="databricks" />)
  const token = screen.getByLabelText('Access token')
  expect(token).toHaveAttribute('type', 'password')
  expect(token).toHaveAttribute('autocomplete', 'new-password')
  await userEvent.click(screen.getByRole('button', { name: 'Show the access token' }))
  expect(token).toHaveAttribute('type', 'text')
  await userEvent.click(screen.getByRole('button', { name: 'Hide the access token' }))
  expect(token).toHaveAttribute('type', 'password')
})

it('turns TLS off', async () => {
  render(<Form dbType="clickhouse" />)
  const tls = screen.getByRole('checkbox', { name: 'Use TLS (secure)' })
  expect(tls).toBeChecked()
  await userEvent.click(tls)
  expect(tls).not.toBeChecked()
  expect(typed).toEqual({ secure: 'false' })
})

it('remembers that TLS is off', () => {
  render(<Form dbType="clickhouse" saved={{ secure: false }} />)
  expect(screen.getByRole('checkbox', { name: 'Use TLS (secure)' })).not.toBeChecked()
})
