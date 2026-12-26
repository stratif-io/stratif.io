import { expect, it } from 'vitest'
import { changesIn, credentialsFrom, fieldsOf } from '../credentials'

it('names what each database needs', () => {
  expect(fieldsOf('databricks').map(({ name }) => name)).toEqual(['host', 'http_path', 'token'])
  expect(fieldsOf('sqlite').map(({ name }) => name)).toEqual(['file_path'])
})

it('sends everything for a new connection, even what is empty', () => {
  expect(credentialsFrom('postgresql', { host: 'db.example.com' })).toEqual({
    host: 'db.example.com',
    port: 5432,
    database: '',
    user: '',
    password: '',
  })
})

it('sends the port as a number', () => {
  expect(credentialsFrom('clickhouse', { port: '9440' })).toMatchObject({ port: 9440 })
})

it('knows a file on S3 from a file on the disk', () => {
  expect(credentialsFrom('duckdb', { file_path: 's3://bucket/shop.duckdb' })).toEqual({
    s3_path: 's3://bucket/shop.duckdb',
  })
  expect(credentialsFrom('duckdb', { file_path: '/data/shop.duckdb' })).toEqual({
    file_path: '/data/shop.duckdb',
  })
})

it('leaves out a role that nobody gave', () => {
  expect(credentialsFrom('snowflake', {})).not.toHaveProperty('role')
  expect(credentialsFrom('snowflake', { role: 'READER' })).toHaveProperty('role', 'READER')
})

it('needs no key for a server that has its own Google account', () => {
  const place = { project: 'shop-123', dataset: 'analytics_42' }
  expect(credentialsFrom('bigquery', place)).toEqual(place)
  expect(credentialsFrom('bigquery', { ...place, gb_per_query: '50' })).toEqual({
    ...place,
    gb_per_query: '50',
  })
})

it('talks to ClickHouse over TLS until somebody says otherwise', () => {
  expect(credentialsFrom('clickhouse', {})).toHaveProperty('secure', true)
  expect(credentialsFrom('clickhouse', { secure: 'false' })).toHaveProperty('secure', false)
})

it('sends only what was typed for a connection that exists', () => {
  expect(changesIn('postgresql', { user: 'reader' })).toEqual({ user: 'reader' })
  expect(changesIn('clickhouse', { secure: 'false' })).toEqual({ secure: false })
})

it('forgets the file on the disk when it moves to S3: the server would still read it', () => {
  expect(changesIn('duckdb', { file_path: 's3://bucket/shop.duckdb' })).toEqual({
    file_path: null,
    s3_path: 's3://bucket/shop.duckdb',
  })
})

it('takes an empty field for no change, and an empty port for the usual one', () => {
  expect(changesIn('postgresql', { password: '', port: '' })).toEqual({ port: 5432 })
})
