import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@stratif-io/design-system'
import { DbLogo } from '@/components/DbLogo'
import { useAnalytics } from '@/lib/analytics'
import type { DbType } from '@/types'
import { ConnectionSetupLayout } from './components/ConnectionSetupLayout'
import { CredentialFields } from './components/CredentialFields'
import { Problem } from './components/Step'
import { credentialsFrom, type Typed } from './credentials'
import { ENGINES } from './engines'
import { useCreateConnection, useTestConnection } from './hooks/useConnectionsData'

/** The first of the four steps, for a connection that does not exist yet. */
export function NewConnectionPage() {
  const navigate = useNavigate()
  const { track } = useAnalytics()
  const create = useCreateConnection()
  const test = useTestConnection()
  const [name, setName] = useState('')
  const [dbType, setDbType] = useState<DbType>('duckdb')
  const [typed, setTyped] = useState<Typed>({})

  function submit(event: FormEvent) {
    event.preventDefault()
    create.mutate(
      { name, db_type: dbType, credentials: credentialsFrom(dbType, typed) },
      {
        onSuccess: ({ id }) => {
          track('connection_created', { db_type: dbType })
          test.mutate(id, {
            onSettled: (answer) =>
              navigate(`/connections/${id}/${answer?.ok ? 'events' : 'credentials'}`),
          })
        },
      }
    )
  }

  return (
    <ConnectionSetupLayout
      title="Connect a database"
      line="First how to reach it. Then stratif.io looks for your events, and shows what it found."
      step="credentials"
    >
      <form onSubmit={submit} className="flex max-w-[560px] flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="database-type">Database type</Label>
          <Select value={dbType} onValueChange={(value) => setDbType(value as DbType)}>
            <SelectTrigger id="database-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ENGINES.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  <span className="flex items-center gap-2">
                    <DbLogo dbType={value} size={16} />
                    {label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="connection-name">Connection name</Label>
          <Input
            id="connection-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Product warehouse"
            maxLength={100}
            pattern=".*\S.*"
            required
          />
        </div>
        <CredentialFields
          dbType={dbType}
          typed={typed}
          onType={(field, value) => setTyped({ ...typed, [field]: value })}
        />
        {create.error && <Problem>{create.error.message}</Problem>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button type="submit" loading={create.isPending || test.isPending}>
            Create connection
          </Button>
          <Button type="button" variant="ghost" onClick={() => navigate('/connections')}>
            Cancel
          </Button>
          <span role="status" className="text-sm text-muted-foreground">
            {test.isPending && 'Testing the connection…'}
          </span>
        </div>
      </form>
    </ConnectionSetupLayout>
  )
}
