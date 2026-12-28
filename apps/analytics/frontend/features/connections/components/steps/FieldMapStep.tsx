import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button, randomId } from '@stratif-io/design-system'
import { ALWAYS_SAID, inSentence } from '@/lib/conditions'
import { TYPOGRAPHY } from '@/lib/constants'
import { listed } from '@/lib/words'
import type { CustomProperty, FilterField } from '@/types'
import type { SchemaForm } from '../../hooks/useSchemaForm'
import { hasColumn, propertyName, type UserIdentityKey } from '../../utils/schema'
import { Problem, Step } from '../Step'
import { CATEGORIES, OTHER, iconOf } from './fieldmap/categories'
import { Choice } from './fieldmap/Choice'
import { FieldRow } from './fieldmap/FieldRow'
import { LeaveGuard } from './fieldmap/LeaveGuard'
import { PropertyGroup } from './fieldmap/PropertyGroup'
import { PropertyHeads, PropertyRow } from './fieldmap/PropertyRow'

const REQUIRED = [
  { key: 'userIdField', label: 'User ID', ref: '$user_id_field' },
  { key: 'eventNameField', label: 'Event name', ref: '$event_name_field' },
  { key: 'timestampField', label: 'Timestamp', ref: null }, // every question says when
] as const

const IDENTITY: { key: UserIdentityKey; label: string }[] = [
  { key: 'email_field', label: 'Email' },
  { key: 'first_name_field', label: 'First name' },
  { key: 'last_name_field', label: 'Last name' },
  { key: 'date_of_birth_field', label: 'Date of birth' },
  { key: 'phone_field', label: 'Phone' },
]
const PERSON = 'person' // the group of the fields above

/** The filters that end every question: "country and device". */
function endingOf(filters: FilterField[]) {
  const names = filters.slice(0, ALWAYS_SAID).map(({ label }) => inSentence(label))
  return names.length === 1 ? `only ${names[0]} so far` : listed(names) || 'none so far'
}

interface FieldMapStepProps {
  settings: SchemaForm
  /** Every column of the events, once they are read. */
  columns?: string[]
  onNext: () => void
}

/** Which column holds what. */
export function FieldMapStep({ settings, columns: known, onNext }: FieldMapStepProps) {
  const {
    form,
    updateForm,
    setForm,
    pendingDetections,
    setPendingDetections,
    detectedColumns,
    enabledFields,
    setEnabledFields,
    filters,
    toggleFilter,
    detect,
    foundNothing,
    handleDetect,
    acceptDetection,
    rejectDetection,
    acceptAllDetections,
    upsert,
    upsertFilter,
    retry,
  } = settings
  const { customProps, userIdentityFields } = form

  const isColumn = (path: string) => !known || hasColumn(known, path)
  const isMissing = (path: string | null) => !!path && !isColumn(path)
  const identities = Object.values(userIdentityFields)
  const mappedTo = [...REQUIRED.map(({ key }) => form[key]), ...customProps.map(({ path }) => path)]
  const missing = [...new Set([...mappedTo, ...identities].filter(isMissing))]

  // The groups are closed, except while there is something to see to in them.
  const isReviewing = pendingDetections.length > 0
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  const isOpen = (group: string, paths: (string | null)[]) =>
    opened[group] ?? (isReviewing || paths.some(isMissing))
  const open = (group: string, isOpen = true) =>
    setOpened((others) => ({ ...others, [group]: isOpen }))

  const suggestionFor = (key: string) => pendingDetections.find(({ fieldKey }) => fieldKey === key)
  const columns = [...(known ?? []), ...detectedColumns.map(({ name }) => name)]
  const used = new Set([
    ...REQUIRED.map(({ key }) => form[key]),
    ...IDENTITY.map(({ key }) => suggestionFor(key)?.proposedColumn ?? userIdentityFields[key]),
  ])
  const free = columns.filter((column) => !used.has(column))

  function setIdentity(key: UserIdentityKey, column: string | null) {
    updateForm({ userIdentityFields: { ...userIdentityFields, [key]: column } })
    rejectDetection(key)
    open(PERSON)
  }

  function add(category?: string) {
    const property: CustomProperty = {
      id: randomId(),
      name: '',
      path: '',
      type: 'string',
      category,
    }
    setForm((prev) => ({ ...prev, customProps: [...prev.customProps, property] }))
    open(category ?? OTHER)
  }

  /** Changes properties, and their filters with them. */
  function change(properties: CustomProperty[], patch: Partial<CustomProperty>) {
    const isChanged = new Set(properties.map(({ id }) => id))
    setForm((prev) => ({
      ...prev,
      customProps: prev.customProps.map((one) =>
        isChanged.has(one.id) ? { ...one, ...patch } : one
      ),
    }))
    const { name, category } = patch
    const said = {
      ...(name !== undefined && { label: propertyName({ ...properties[0], name }) }),
      ...(category && { icon: iconOf(category) }),
    }
    setEnabledFields((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([ref, filter]) => [
          ref,
          isChanged.has(ref) ? { ...filter, ...said } : filter,
        ])
      )
    )
    // It stays in sight, even when it was open only for what was wrong.
    open(category ?? properties[0].category ?? OTHER)
  }

  const groups = CATEGORIES.map((category) => {
    const properties = customProps.filter((one) => (one.category ?? OTHER) === category.id)
    const paths = properties.map(({ path }) => path)
    return { ...category, properties, isShown: isOpen(category.id, paths) }
  }).filter(({ properties }) => properties.length > 0)
  const isPersonOpen = isOpen(PERSON, identities)
  const mapped = REQUIRED.filter(({ key }) => form[key]).length

  return (
    <Step
      title="Field map"
      line={`Which column holds what. Every question ends with the first two filters: ${endingOf(filters)}.`}
      saves={[upsert, upsertFilter]}
      onRetry={retry}
      action={
        form.eventsTable && (
          <Button
            size="sm"
            variant={mapped || isReviewing ? 'outline' : 'default'}
            data-testid="detect-btn"
            loading={detect.isPending}
            onClick={() => {
              setOpened({})
              handleDetect()
            }}
          >
            {detect.isPending ? 'Detecting…' : 'Detect from schema'}
          </Button>
        )
      }
    >
      {detect.error && <Problem>The columns could not be read: {detect.error.message}</Problem>}
      {missing.length > 0 && (
        <Problem>
          Your events have no {missing.length === 1 ? 'column' : 'columns'} called{' '}
          {listed(missing.map((path) => `“${path}”`))}. Choose another one, or remove what uses it.
        </Problem>
      )}
      {foundNothing && (
        <p role="status" className="mt-3 text-sm">
          Nothing new in {form.eventsTable}.
        </p>
      )}
      {isReviewing && (
        <div
          data-testid="detect-banner"
          role="status"
          className="mt-4 flex flex-wrap items-center justify-end gap-2 rounded-lg bg-selected py-2 pl-4 pr-2 text-sm max-[480px]:pt-3"
        >
          <span className="mr-auto font-medium max-[480px]:w-full">
            {pendingDetections.length} {pendingDetections.length === 1 ? 'field' : 'fields'}{' '}
            auto-detected from schema
          </span>
          <Button size="sm" variant="ghost" onClick={() => setPendingDetections([])}>
            Dismiss
          </Button>
          <Button size="sm" onClick={acceptAllDetections}>
            Accept all
          </Button>
        </div>
      )}

      <div className="mt-6 flex items-baseline gap-2.5 border-b pb-2">
        <h3 className={TYPOGRAPHY.cardTitle}>Required fields</h3>
        <span className="text-sm text-faint">
          {mapped} / {REQUIRED.length} mapped
        </span>
        <span aria-hidden="true" className="ml-auto w-11 text-center text-[12.5px] text-faint">
          Filter
        </span>
      </div>
      {REQUIRED.map(({ key, label, ref }) => (
        <FieldRow
          key={key}
          testId={`field-row-${key}`}
          label={label}
          required
          value={form[key]}
          pending={suggestionFor(key)}
          colNames={columns}
          isColumn={isColumn}
          filterEnabled={!!ref && !!form[key] && !!enabledFields[ref]}
          onFilterToggle={ref ? () => toggleFilter(ref, label, 'Activity') : undefined}
          onAccept={() => acceptDetection(key)}
          onReject={() => rejectDetection(key)}
          onChange={(column) => {
            updateForm({ [key]: column })
            rejectDetection(key)
          }}
        />
      ))}

      <div className="mt-9 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-2">
        <div className="flex items-baseline gap-2.5">
          <h3 className={TYPOGRAPHY.cardTitle}>Event properties</h3>
          <span className="text-sm text-faint max-desk:hidden">What else the events say</span>
        </div>
        <Button size="sm" variant="outline" onClick={() => add()}>
          <Plus className="size-4" aria-hidden="true" />
          Add property
        </Button>
      </div>
      {customProps.length === 0 && (
        <div className="border-b py-3">
          <button
            type="button"
            onClick={() => add()}
            className="w-full rounded-lg border border-dashed border-mark py-7 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            + Add your first event property
          </button>
        </div>
      )}
      {groups.map(({ id: category, label, properties, isShown }) => (
        <PropertyGroup
          key={category}
          title={label}
          names={properties.map(propertyName)}
          count={properties.length}
          isOpen={isShown}
          onToggle={() => open(category, !isShown)}
        >
          <PropertyHeads />
          {properties.map((property) => (
            <PropertyRow
              key={property.id}
              property={property}
              colNames={free}
              isColumn={isColumn}
              isFilter={!!enabledFields[property.id!]}
              onChange={(patch) => change([property], patch)}
              onFilterToggle={() =>
                toggleFilter(property.id!, propertyName(property), iconOf(category))
              }
              onRemove={() =>
                setForm((prev) => ({
                  ...prev,
                  customProps: prev.customProps.filter(({ id }) => id !== property.id),
                }))
              }
            />
          ))}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => add(category === OTHER ? undefined : category)}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add to {label}
            </Button>
            {properties.length > 1 && (
              <Choice
                label={`Move all of ${label}`}
                placeholder="Move all to…"
                value=""
                options={CATEGORIES.filter(({ id }) => id !== category)}
                onChange={(id) => change(properties, { category: id })}
                className="h-8 w-auto bg-transparent text-muted-foreground hover:bg-accent max-desk:h-10"
              />
            )}
          </div>
        </PropertyGroup>
      ))}
      <PropertyGroup
        title="User identity"
        names={IDENTITY.map(({ label }) => label.toLowerCase())}
        count={`${identities.filter(Boolean).length} / ${IDENTITY.length} mapped`}
        isOpen={isPersonOpen}
        onToggle={() => open(PERSON, !isPersonOpen)}
      >
        <p className="pb-1 text-sm text-muted-foreground">
          No page shows these columns: they are only useful as filters.
        </p>
        {IDENTITY.map(({ key, label }) => (
          <FieldRow
            key={key}
            testId={`identity-row-${key}`}
            label={label}
            value={userIdentityFields[key] ?? ''}
            pending={suggestionFor(key)}
            colNames={columns}
            isColumn={isColumn}
            filterEnabled={!!userIdentityFields[key] && !!enabledFields[`$${key}`]}
            onFilterToggle={() => toggleFilter(`$${key}`, label, 'CircleUserRound')}
            onAccept={() => acceptDetection(key)}
            onReject={() => rejectDetection(key)}
            onChange={(column) => setIdentity(key, column)}
            onClear={() => setIdentity(key, null)}
          />
        ))}
      </PropertyGroup>

      <Button
        className="mt-7"
        variant={mapped === REQUIRED.length ? 'default' : 'outline'}
        onClick={onNext}
      >
        Next
      </Button>
      <LeaveGuard
        waiting={pendingDetections.length}
        onForget={() => setPendingDetections([])}
        onAccept={acceptAllDetections}
      />
    </Step>
  )
}
