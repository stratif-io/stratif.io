import { cn } from '@/lib/utils'
import type { DbType } from '@/types'

import PostgreSQLIcon from '@/assets/db-logos/postgresql.svg?react'
import MySQLIcon from '@/assets/db-logos/mysql.svg?react'
import DuckDBIcon from '@/assets/db-logos/duckdb.svg?react'
import DatabricksIcon from '@/assets/db-logos/databricks.svg?react'
import SnowflakeIcon from '@/assets/db-logos/snowflake.svg?react'
import ClickHouseIcon from '@/assets/db-logos/clickhouse.svg?react'
import BigQueryIcon from '@/assets/db-logos/bigquery.svg?react'
import SQLiteIcon from '@/assets/db-logos/sqlite.svg?react'

interface DbLogoProps {
  dbType: DbType | string
  className?: string
  size?: number
}

const DB_ICONS: Record<string, React.ComponentType<React.SVGProps<SVGSVGElement>>> = {
  postgresql: PostgreSQLIcon,
  mysql: MySQLIcon,
  duckdb: DuckDBIcon,
  databricks: DatabricksIcon,
  snowflake: SnowflakeIcon,
  clickhouse: ClickHouseIcon,
  bigquery: BigQueryIcon,
  sqlite: SQLiteIcon,
}

function GenericDbLogo({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <ellipse cx="16" cy="9" rx="11" ry="4" fill="currentColor" opacity=".5" />
      <path
        d="M5 9v5c0 2.2 4.9 4 11 4s11-1.8 11-4V9c0 2.2-4.9 4-11 4S5 11.2 5 9z"
        fill="currentColor"
        opacity=".35"
      />
      <path
        d="M5 14v5c0 2.2 4.9 4 11 4s11-1.8 11-4v-5c0 2.2-4.9 4-11 4S5 16.2 5 14z"
        fill="currentColor"
        opacity=".25"
      />
      <path
        d="M5 19v5c0 2.2 4.9 4 11 4s11-1.8 11-4v-5c0 2.2-4.9 4-11 4S5 21.2 5 19z"
        fill="currentColor"
        opacity=".15"
      />
    </svg>
  )
}

export function DbLogo({ dbType, className, size = 20 }: DbLogoProps) {
  const Icon = DB_ICONS[dbType]
  return (
    <span className={cn('text-muted-foreground', className)}>
      {Icon ? <Icon width={size} height={size} /> : <GenericDbLogo size={size} />}
    </span>
  )
}
