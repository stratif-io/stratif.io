import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Skeleton } from '@stratif-io/design-system'
import { useAppStore } from '@/stores'
import type { Connection } from '@/types'
import { ConnectionSetupLayout } from './components/ConnectionSetupLayout'
import { Problem } from './components/Step'
import { AdvancedStep } from './components/steps/AdvancedStep'
import { CredentialsStep } from './components/steps/CredentialsStep'
import { FieldMapStep } from './components/steps/FieldMapStep'
import { TableStep } from './components/steps/TableStep'
import { engineName } from './engines'
import { useConnection, useConnectionTest, useSchemaConfig } from './hooks/useConnectionsData'
import { useSchemaForm } from './hooks/useSchemaForm'
import { stepAt, stepsDone, type ConnectionStep } from './steps'

/** The settings, once we know them. They outlive the step where they change. */
function Settings({ connection }: { connection: Connection }) {
  const { id, name, db_type } = connection
  const navigate = useNavigate()
  const { tab } = useParams()
  const { data: saved } = useSchemaConfig(id)
  const { status } = useConnectionTest(id)
  const settings = useSchemaForm(id)
  const { form, saveNow, upsert } = settings

  const step = stepAt(tab, saved)
  const open = (next: ConnectionStep) => navigate(`/connections/${id}/${next}`)

  return (
    <ConnectionSetupLayout
      title={name}
      engine={engineName(db_type)}
      status={status}
      step={step}
      onStep={open}
      done={stepsDone(form, status === 'connected')}
      table={form.eventsTable}
    >
      {step === 'credentials' && (
        <CredentialsStep connection={connection} onNext={() => open('table')} />
      )}
      {step === 'table' && (
        <TableStep
          connId={id}
          currentTable={form.eventsTable}
          save={upsert}
          onConfirm={(eventsTable) =>
            saveNow({ eventsTable }, { onSuccess: () => open('fieldmap') })
          }
        />
      )}
      {step === 'fieldmap' && <FieldMapStep settings={settings} onNext={() => open('advanced')} />}
      {step === 'advanced' && (
        <AdvancedStep settings={settings} onDone={() => navigate('/connections')} />
      )}
    </ConnectionSetupLayout>
  )
}

/** How to reach a warehouse, and what is in it. */
export function ConnectionDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const connection = useConnection(id)
  const schema = useSchemaConfig(id)
  const error = connection.error ?? schema.error

  // The other pages ask the connection that is being set up.
  const setActive = useAppStore((state) => state.setActiveConnectionId)
  useEffect(() => {
    setActive(id)
  }, [id, setActive])

  if (error)
    return (
      <>
        <Problem>{error.message}</Problem>
        <Button variant="outline" className="mt-4" onClick={() => navigate('/connections')}>
          Back to connections
        </Button>
      </>
    )
  if (!connection.data || schema.isPending) return <Skeleton className="h-60" />
  return <Settings key={id} connection={connection.data} />
}
