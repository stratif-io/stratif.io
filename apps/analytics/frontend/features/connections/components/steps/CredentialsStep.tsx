import { useState } from 'react'
import { Button, Input, Label } from '@stratif-io/design-system'
import type { Connection } from '@/types'
import { changesIn, type Typed } from '../../credentials'
import { useAutosave } from '../../hooks/useAutosave'
import {
  useConnectionCredentials,
  useConnectionTest,
  useUpdateConnection,
} from '../../hooks/useConnectionsData'
import { CredentialFields } from '../CredentialFields'
import { Step } from '../Step'

interface CredentialsStepProps {
  connection: Connection
  onNext: () => void
}

export function CredentialsStep({ connection, onNext }: CredentialsStepProps) {
  const { id, db_type: dbType } = connection
  const { status, reason, test } = useConnectionTest(id)
  const { data: saved } = useConnectionCredentials(id)
  const update = useUpdateConnection(id)
  const { later } = useAutosave(1000)
  const [form, setForm] = useState({ name: connection.name, typed: {} as Typed })

  function save({ name, typed }: typeof form) {
    const credentials = changesIn(dbType, typed)
    const changes = {
      ...(name.trim() && name !== connection.name && { name }),
      ...(Object.keys(credentials).length > 0 && { credentials }),
    }
    if (Object.keys(changes).length > 0) update.mutate(changes)
  }

  function change(patch: Partial<typeof form>) {
    const next = { ...form, ...patch }
    setForm(next)
    later(() => save(next))
  }

  return (
    <Step
      title="Credentials"
      line="A change is saved by itself, then the connection is tested again."
      saves={[update]}
      onRetry={() => save(form)}
    >
      <form className="mt-5 max-w-[560px]" onSubmit={(event) => event.preventDefault()}>
        <div className="mb-4 flex flex-col gap-2">
          <Label htmlFor="connection-name">Connection name</Label>
          <Input
            id="connection-name"
            value={form.name}
            maxLength={100}
            onChange={(event) => change({ name: event.target.value })}
          />
        </div>
        <CredentialFields
          dbType={dbType}
          saved={saved?.fields}
          typed={form.typed}
          onType={(name, value) => change({ typed: { ...form.typed, [name]: value } })}
        />
      </form>
      <div data-testid="credentials-test-state" role="status" className="mt-6 max-w-[64ch] text-sm">
        {status === 'testing' && <p className="text-muted-foreground">Testing connection…</p>}
        {status === 'connected' && (
          <p className="text-muted-foreground">Connected. Next, the table that holds the events.</p>
        )}
        {status === 'failed' && (
          <>
            <p className="font-medium text-hot-ink">Connection failed</p>
            <p className="mt-1 whitespace-pre-line break-words text-muted-foreground">{reason}</p>
          </>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        <Button disabled={status !== 'connected'} onClick={onNext}>
          Next
        </Button>
        {status === 'failed' && (
          <Button variant="outline" onClick={test}>
            Re-test
          </Button>
        )}
      </div>
    </Step>
  )
}
