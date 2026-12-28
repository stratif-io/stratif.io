import { expect, it } from 'vitest'
import { changesIn, credentialsFrom, fieldsOf, wayOf, waysOf } from '../credentials'
import { ENGINES } from '../engines'

it('names what each database needs', () => {
  expect(fieldsOf('databricks').map(({ name }) => name)).toEqual([
    'host',
    'http_path',
    'token',
    'client_id',
    'client_secret',
    'catalog',
    'schema',
  ])
  expect(fieldsOf('sqlite').map(({ name }) => name)).toEqual(['file_path'])
})

it.each(ENGINES)('knows how to reach $label', ({ value }) => {
  expect(fieldsOf(value)).not.toEqual([])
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

it('finds MySQL and MariaDB on their usual port', () => {
  expect(credentialsFrom('mysql', { host: 'db.example.com' })).toMatchObject({ port: 3306 })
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

it('takes a role away when its field is emptied: the server would still use it', () => {
  expect(changesIn('snowflake', { role: '', warehouse: '' })).toEqual({ role: null })
})

it('has several ways to sign in to some databases', () => {
  expect(waysOf('postgresql')).toEqual([])
  expect(waysOf('snowflake')).toEqual(['Password or token', 'Private key'])
  expect(waysOf('databricks')).toEqual(['Access token', 'Service principal'])
})

it('goes on with the way that the server has, until another one is chosen', () => {
  expect(wayOf('snowflake', {})).toBe('Password or token')
  expect(wayOf('snowflake', {}, { user: 'ann', private_key: null })).toBe('Private key')
  expect(wayOf('snowflake', { way: 'Private key' }, { password: null })).toBe('Private key')
  expect(wayOf('databricks', { way: 'Private key' })).toBe('Access token')
})

it('sends what the chosen way needs, and nothing of the others', () => {
  const typed = { password: 'typed first', private_key: 'PEM', way: 'Private key' }
  expect(credentialsFrom('snowflake', typed)).toEqual({
    account: '',
    user: '',
    private_key: 'PEM',
    warehouse: '',
    database: '',
    schema: '',
  })
})

it('forgets the password when a key takes its place, and not before', () => {
  expect(changesIn('snowflake', { way: 'Private key' })).toEqual({})
  expect(changesIn('snowflake', { way: 'Private key', private_key: 'PEM' })).toEqual({
    private_key: 'PEM',
    private_key_passphrase: null,
    password: null,
  })
  const half = { way: 'Service principal', client_id: 'id' }
  expect(changesIn('databricks', half)).toEqual({ client_id: 'id' })
  expect(changesIn('databricks', { ...half, client_secret: 'secret' })).toEqual({
    client_id: 'id',
    client_secret: 'secret',
    token: null,
  })
})

it('corrects the passphrase of the key that the server has', () => {
  expect(changesIn('snowflake', { private_key_passphrase: 'right' })).toEqual({
    private_key_passphrase: 'right',
  })
})
