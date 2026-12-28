import { Fragment, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Checkbox, Input, Label, Segmented, cn } from '@stratif-io/design-system'
import type { DbType } from '@/types'
import {
  fieldsFor,
  isNeeded,
  shown,
  wayOf,
  waysOf,
  type CredentialField,
  type Saved,
  type Typed,
} from '../credentials'

const WIDTHS = {
  2: 'col-span-2',
  3: 'col-span-3 max-[480px]:col-span-6',
  4: 'col-span-4',
  6: 'col-span-6',
}
const TECHNICAL = 'font-mono text-[13.5px]'

interface FieldProps {
  field: CredentialField
  value: string
  placeholder?: string
  required: boolean
  onChange: (value: string) => void
}

function Secret({ field: { name, label }, value, placeholder, required, onChange }: FieldProps) {
  const [isShown, setShown] = useState(false)
  const Icon = isShown ? EyeOff : Eye
  return (
    <div className="relative">
      <Input
        id={name}
        type={isShown ? 'text' : 'password'}
        autoComplete="new-password"
        value={value}
        placeholder={placeholder}
        required={required}
        onChange={(event) => onChange(event.target.value)}
        className={cn(TECHNICAL, 'pr-10 max-desk:pr-12')}
      />
      <button
        type="button"
        aria-label={`${isShown ? 'Hide' : 'Show'} the ${label.toLowerCase()}`}
        onClick={() => setShown(!isShown)}
        className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-md text-muted-foreground hover:text-foreground max-desk:w-11"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

function Text({ field: { name, port }, value, placeholder, required, onChange }: FieldProps) {
  return (
    <Input
      id={name}
      type={port ? 'number' : 'text'}
      autoComplete="off"
      autoCapitalize="none"
      spellCheck={false}
      value={value}
      placeholder={port ? String(port) : placeholder}
      required={required}
      onChange={(event) => onChange(event.target.value)}
      className={TECHNICAL}
    />
  )
}

interface CredentialFieldsProps {
  dbType: DbType
  /** What the server has, for a connection that exists. */
  saved?: Saved
  typed: Typed
  onType: (name: string, value: string) => void
}

/** What it takes to reach a database. */
export function CredentialFields({ dbType, saved, typed, onType }: CredentialFieldsProps) {
  const way = wayOf(dbType, typed, saved)
  const fields = fieldsFor(dbType, way)
  const firstOfWay = fields.find((field) => field.way)
  const hasAccounts = fields.some(({ isSecret }) => isSecret)
  return (
    <div className="grid grid-cols-6 gap-x-3 gap-y-4">
      {fields.map((field) => {
        const { name, label, isTick, isSecret, columns = 6 } = field
        const value = shown(name, typed, saved)
        if (isTick)
          return (
            <label key={name} className="col-span-6 flex items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={value !== 'false'}
                onCheckedChange={(on) => onType(name, String(on))}
              />
              {label}
            </label>
          )
        const Field = isSecret ? Secret : Text
        return (
          <Fragment key={name}>
            {field === firstOfWay && (
              <div className="col-span-6 flex flex-col items-start gap-2">
                <span className="text-sm font-medium leading-none">Sign in with</span>
                <Segmented
                  label="Sign in with"
                  options={waysOf(dbType).map((value) => ({ value, label: value }))}
                  value={way}
                  onChange={(chosen) => onType('way', chosen)}
                />
              </div>
            )}
            <div className={cn('flex flex-col gap-2', WIDTHS[columns])}>
              <Label htmlFor={name}>{label}</Label>
              <Field
                field={field}
                value={value}
                placeholder={
                  isSecret && saved && name in saved ? 'Leave blank to keep it' : field.placeholder
                }
                required={!saved && isNeeded(field)}
                onChange={(text) => onType(name, text)}
              />
            </div>
          </Fragment>
        )
      })}
      {hasAccounts && (
        <p className="col-span-6 text-sm text-muted-foreground">
          Give it an account that can only read: stratif.io never writes in your database.
        </p>
      )}
    </div>
  )
}
