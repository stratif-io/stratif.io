import type { DbType } from '@/types'

/** What was typed in the form, by field. */
export type Typed = Record<string, string>
/** What the server has. It keeps the secrets to itself: they are there, and null. */
export type Saved = Record<string, string | number | boolean | null>

export interface CredentialField {
  name: string
  label: string
  placeholder?: string
  isSecret?: boolean
  /** Nothing is sent when it is empty. */
  isOptional?: boolean
  /** Some databases let people in with an empty one. */
  canBeEmpty?: boolean
  /** Something to tick: it is ticked until somebody says otherwise. */
  isTick?: boolean
  /** The port to use when nobody gives one. */
  port?: number
  /** How many columns of the form it takes, out of six. */
  columns?: 2 | 3 | 4
  /** The way to sign in that asks for it, in a database that has several. */
  way?: string
}

const HOST: CredentialField = { name: 'host', label: 'Host', columns: 4 }
const PORT: CredentialField = { name: 'port', label: 'Port', columns: 2 }
const DATABASE: CredentialField = { name: 'database', label: 'Database' }
const USER: CredentialField = { name: 'user', label: 'User', columns: 3 }
const PASSWORD: CredentialField = {
  name: 'password',
  label: 'Password',
  placeholder: '••••••••',
  isSecret: true,
  canBeEmpty: true,
  columns: 3,
}

/** In an optional field: what the database does without it. */
const USUAL = 'The usual one'

const FIELDS: Partial<Record<DbType, CredentialField[]>> = {
  duckdb: [
    {
      name: 'file_path',
      label: 'File path or S3 path',
      placeholder: '/path/to/db.duckdb or s3://…',
    },
  ],
  sqlite: [{ name: 'file_path', label: 'File path', placeholder: '/path/to/db.sqlite' }],
  postgresql: [
    { ...HOST, placeholder: 'localhost' },
    { ...PORT, port: 5432 },
    { ...DATABASE, placeholder: 'mydb' },
    { ...USER, placeholder: 'stratifio_reader' },
    PASSWORD,
  ],
  mysql: [
    { ...HOST, placeholder: 'localhost' },
    { ...PORT, port: 3306 },
    { ...DATABASE, placeholder: 'mydb' },
    USER,
    PASSWORD,
  ],
  databricks: [
    { name: 'host', label: 'Workspace host', placeholder: 'dbc-xxxx.cloud.databricks.com' },
    { name: 'http_path', label: 'HTTP path', placeholder: '/sql/1.0/warehouses/…' },
    {
      name: 'token',
      label: 'Access token',
      placeholder: 'dapiXXXXXXXX',
      isSecret: true,
      way: 'Access token',
    },
    { name: 'client_id', label: 'Client ID', way: 'Service principal', columns: 3 },
    {
      name: 'client_secret',
      label: 'Client secret',
      placeholder: '••••••••',
      isSecret: true,
      way: 'Service principal',
      columns: 3,
    },
    { name: 'catalog', label: 'Catalog', placeholder: USUAL, isOptional: true, columns: 3 },
    { name: 'schema', label: 'Schema', placeholder: USUAL, isOptional: true, columns: 3 },
  ],
  snowflake: [
    { name: 'account', label: 'Account', placeholder: 'myorg-account123' },
    { name: 'user', label: 'User' },
    {
      name: 'password',
      label: 'Password or access token',
      placeholder: '••••••••',
      isSecret: true,
      way: 'Password or token',
    },
    {
      name: 'private_key',
      label: 'Private key',
      placeholder: '-----BEGIN PRIVATE KEY-----…',
      isSecret: true,
      way: 'Private key',
    },
    {
      name: 'private_key_passphrase',
      label: 'Passphrase of the key',
      placeholder: 'If it has one',
      isSecret: true,
      isOptional: true,
      way: 'Private key',
    },
    { name: 'warehouse', label: 'Warehouse', placeholder: 'COMPUTE_WH' },
    { ...DATABASE, columns: 3 },
    { name: 'schema', label: 'Schema', columns: 3 },
    { name: 'role', label: 'Role', placeholder: USUAL, isOptional: true },
  ],
  bigquery: [
    { name: 'project', label: 'Project', placeholder: 'my-project-123456', columns: 3 },
    { name: 'dataset', label: 'Dataset', placeholder: 'analytics_123456789', columns: 3 },
    {
      name: 'service_account_key',
      label: 'Service account key (JSON)',
      placeholder: '{"type": "service_account", …}',
      isSecret: true,
      isOptional: true,
    },
    {
      name: 'gb_per_query',
      label: 'Limit per query (GB)',
      placeholder: '25',
      isOptional: true,
    },
  ],
  clickhouse: [
    HOST,
    { ...PORT, port: 8443 },
    DATABASE,
    USER,
    PASSWORD,
    { name: 'secure', label: 'Use TLS (secure)', isTick: true },
  ],
}

export const fieldsOf = (dbType: DbType) => FIELDS[dbType] ?? []

/** The ways to sign in, the simplest first. Most databases have only one, without a name. */
export const waysOf = (dbType: DbType) => [
  ...new Set(fieldsOf(dbType).flatMap(({ way }) => way ?? [])),
]

/** The way that was chosen, or else the one that the server has. */
export function wayOf(dbType: DbType, typed: Typed, saved: Saved = {}) {
  const ways = waysOf(dbType)
  const known = fieldsOf(dbType).find(({ name, way }) => way && name in saved)?.way
  return ways.includes(typed.way) ? typed.way : (known ?? ways[0])
}

/** What to ask to somebody who signs in this way. */
export const fieldsFor = (dbType: DbType, chosen?: string) =>
  fieldsOf(dbType).filter(({ way }) => way === undefined || way === chosen)

/** Without it, there is no connection. */
export const isNeeded = ({ isOptional, canBeEmpty, port }: CredentialField) =>
  !isOptional && !canBeEmpty && !port

/** What a field shows: what was typed, or what the server has. */
export const shown = (name: string, typed: Typed, saved: Saved = {}) =>
  typed[name] ?? String(saved[name] ?? (name === 'file_path' ? saved.s3_path : null) ?? '')

function given(fields: CredentialField[], typed: Typed): Record<string, unknown> {
  return Object.fromEntries(
    fields.flatMap(({ name, port, isTick, isOptional }): [string, unknown][] => {
      const value = typed[name] ?? ''
      if (isTick) return [[name, value !== 'false']]
      if (port) return [[name, parseInt(value) || port]]
      if (isOptional && !value) return []
      if (name === 'file_path' && value.startsWith('s3://')) return [['s3_path', value]]
      return [[name, value]]
    })
  )
}

/** Everything that a new connection needs. */
export const credentialsFrom = (dbType: DbType, typed: Typed) =>
  given(fieldsFor(dbType, wayOf(dbType, typed)), typed)

/** What changes in a connection that exists. The server keeps the rest, and forgets what is null. */
export function changesIn(dbType: DbType, typed: Typed) {
  const way = wayOf(dbType, typed, typed)
  const isTyped = ({ name }: CredentialField) => Boolean(typed[name])
  const changes = given(
    fieldsFor(dbType, way).filter((field) => isTyped(field) || (field.port && field.name in typed)),
    typed
  )
  const needed = fieldsOf(dbType).filter(
    (field) => field.way && field.way === way && isNeeded(field)
  )
  const signsInAnew = needed.length > 0 && needed.every(isTyped)
  const gone = fieldsOf(dbType).filter(({ name, way: itsWay, isOptional }) =>
    itsWay ? signsInAnew && !(name in changes) : isOptional && typed[name] === ''
  )
  return {
    ...changes,
    ...Object.fromEntries(gone.map(({ name }) => [name, null])),
    // It would go on with the file on the disk, if it still had one.
    ...(changes.s3_path ? { file_path: null } : {}),
  }
}
