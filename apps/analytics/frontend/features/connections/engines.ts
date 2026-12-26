import type { DbType } from '@/types'

/** The warehouses that stratif.io can ask. */
export const ENGINES: { value: DbType; label: string }[] = [
  { value: 'duckdb', label: 'DuckDB' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'databricks', label: 'Databricks' },
  { value: 'snowflake', label: 'Snowflake' },
  { value: 'bigquery', label: 'BigQuery' },
  { value: 'clickhouse', label: 'ClickHouse' },
  { value: 'sqlite', label: 'SQLite' },
]

export const engineName = (type: string) =>
  ENGINES.find(({ value }) => value === type)?.label ?? type
