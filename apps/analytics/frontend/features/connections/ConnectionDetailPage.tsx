import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Skeleton } from '@stratif-io/design-system'
import { useAppStore } from '@/stores'
import type { Connection } from '@/types'
import { ConnectionSetupLayout } from './components/ConnectionSetupLayout'
import { Problem } from './components/Step'
import { AdvancedStep } from './components/steps/AdvancedStep'
import { CredentialsStep } from './components/steps/CredentialsStep'
import { EventsStep } from './components/steps/EventsStep'
import { FieldMapStep } from './components/steps/FieldMapStep'
import { engineName } from './engines'
import {
  useConnection,
  useConnectionTest,
  useSchemaConfig,
  useSetupColumns,
} from './hooks/useConnectionsData'
import { useSchemaForm } from './hooks/useSchemaForm'
import { stepAt, stepsDone, type ConnectionStep } from './steps'
import { firstAddress } from './utils/firstAddress'

/** The settings, once we know them. They outlive the step where they change. */
function Settings({ connection }: { connection: Connection }) {
  const { id, name, db_type } = connection
  const navigate = useNavigate()
  const { tab } = useParams()
  const { data: saved } = useSchemaConfig(id)
  const { status } = useConnectionTest(id)
  const settings = useSchemaForm(id)

  const step = stepAt(tab, saved)
  const { data: events } = useSetupColumns(id, step === 'fieldmap')
  const open = (next: ConnectionStep) => navigate(`/connections/${id}/${next}`)

  return (
    <ConnectionSetupLayout
      title={name}
      engine={engineName(db_type)}
      status={status}
      step={step}
      onStep={open}
      done={stepsDone(settings.form, status === 'connected')}
      table={settings.form.eventsTable}
    >
      {step === 'credentials' && (
        <CredentialsStep connection={connection} onNext={() => open('events')} />
      )}
      {step === 'events' && (
        <EventsStep
          connId={id}
          settings={settings}
          onUsed={({ preview }) => navigate(firstAddress(id, preview))}
          onNext={() => open('fieldmap')}
        />
      )}
      {step === 'fieldmap' && (
        <FieldMapStep
          settings={settings}
          columns={events?.columns}
          onNext={() => open('advanced')}
        />
      )}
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
