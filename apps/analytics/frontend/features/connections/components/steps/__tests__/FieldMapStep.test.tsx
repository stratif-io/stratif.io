import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useBlocker } from 'react-router-dom'
import type { SchemaForm } from '../../../hooks/useSchemaForm'
import { FieldMapStep } from '../FieldMapStep'

vi.mock('react-router-dom', () => ({ useBlocker: vi.fn(() => ({ state: 'unblocked' })) }))

const baseHookReturn = {
  form: {
    userIdField: 'user_id',
    eventNameField: 'event_name',
    timestampField: 'created_at',
    eventsTable: 'public.events',
    customProps: [],
    userIdentityFields: {
      email_field: null,
      first_name_field: null,
      last_name_field: null,
      date_of_birth_field: null,
      phone_field: null,
    },
    sessionTimeoutMinutes: 30,
    resurrectionWindowDays: 30,
    powerUserThresholdDays: 4,
  },
  updateForm: vi.fn(),
  setForm: vi.fn(),
  pendingDetections: [],
  setPendingDetections: vi.fn(),
  detectedColumns: [],
  enabledFields: {},
  setEnabledFields: vi.fn(),
  filters: [],
  toggleFilter: vi.fn(),
  detect: { isPending: false },
  handleDetect: vi.fn(),
  acceptDetection: vi.fn(),
  rejectDetection: vi.fn(),
  acceptAllDetections: vi.fn(),
  upsert: { isPending: false, isSuccess: false, isError: false },
  upsertFilter: { isPending: false, isSuccess: false, isError: false },
}

function renderStep(overrides = {}, columns?: string[]) {
  const onNext = vi.fn()
  const settings = { ...baseHookReturn, ...overrides } as unknown as SchemaForm
  render(<FieldMapStep settings={settings} columns={columns} onNext={onNext} />)
  return { onNext }
}

/** From the keyboard: jsdom has no pointer to open a list with. */
async function choose(list: string, option: string) {
  screen.getByRole('combobox', { name: list }).focus()
  await userEvent.keyboard('{Enter}')
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

beforeEach(() => vi.clearAllMocks())

describe('FieldMapStep', () => {
  it('renders all three required field rows', () => {
    renderStep()
    expect(screen.getByTestId('field-row-userIdField')).toBeInTheDocument()
    expect(screen.getByTestId('field-row-eventNameField')).toBeInTheDocument()
    expect(screen.getByTestId('field-row-timestampField')).toBeInTheDocument()
  })

  it('shows detect button when eventsTable is set', () => {
    renderStep()
    expect(screen.getByTestId('detect-btn')).toBeInTheDocument()
  })

  it('hides detect button when eventsTable is empty', () => {
    renderStep({ form: { ...baseHookReturn.form, eventsTable: '' } })
    expect(screen.queryByTestId('detect-btn')).not.toBeInTheDocument()
  })

  it('calls handleDetect when detect button clicked', async () => {
    const handleDetect = vi.fn()
    renderStep({ handleDetect })
    await userEvent.click(screen.getByTestId('detect-btn'))
    expect(handleDetect).toHaveBeenCalled()
  })

  it('shows detect banner when pendingDetections present', () => {
    renderStep({
      pendingDetections: [{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }],
    })
    expect(screen.getByTestId('detect-banner')).toBeInTheDocument()
    expect(screen.getByText(/1 field.*detected/i)).toBeInTheDocument()
  })

  it('says when the table has nothing new', () => {
    renderStep({ foundNothing: true })
    expect(screen.getByRole('status')).toHaveTextContent('Nothing new in public.events.')
  })

  it('does not show detect banner when no pendingDetections', () => {
    renderStep()
    expect(screen.queryByTestId('detect-banner')).not.toBeInTheDocument()
  })

  it('calls acceptAllDetections when Accept all clicked in banner', async () => {
    const acceptAllDetections = vi.fn()
    renderStep({
      acceptAllDetections,
      pendingDetections: [{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }],
    })
    await userEvent.click(screen.getByRole('button', { name: /accept all/i }))
    expect(acceptAllDetections).toHaveBeenCalled()
  })

  it('clears pendingDetections when Dismiss clicked in banner', async () => {
    const setPendingDetections = vi.fn()
    renderStep({
      setPendingDetections,
      pendingDetections: [{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }],
    })
    await userEvent.click(screen.getByRole('button', { name: /dismiss/i }))
    expect(setPendingDetections).toHaveBeenCalledWith([])
  })

  it('shows required field count in section header', () => {
    renderStep()
    // user_id, event_name, created_at all mapped → 3/3
    expect(screen.getByText('3 / 3 mapped')).toBeInTheDocument()
  })

  it('shows amber suggested row for pending required field', () => {
    renderStep({
      pendingDetections: [{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }],
    })
    expect(screen.getByTestId('field-row-userIdField')).toHaveAttribute('data-suggested', 'true')
  })

  it('calls acceptDetection when ✓ clicked on suggested required row', async () => {
    const acceptDetection = vi.fn()
    renderStep({
      acceptDetection,
      pendingDetections: [{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }],
    })
    await userEvent.click(screen.getByTestId('accept-userIdField'))
    expect(acceptDetection).toHaveBeenCalledWith('userIdField')
  })

  const IDENTITY = ['email', 'first_name', 'last_name', 'date_of_birth', 'phone']
  const identityRows = () =>
    screen.queryAllByTestId(/^identity-row-/).map((row) => row.dataset.testid)

  it('keeps the fields about the person closed until somebody wants them', async () => {
    renderStep()
    const group = screen.getByRole('button', { name: /user identity/i })
    expect(group).toHaveTextContent('0 / 5 mapped')
    expect(identityRows()).toEqual([])
    await userEvent.click(group)
    expect(identityRows()).toEqual(IDENTITY.map((field) => `identity-row-${field}_field`))
    expect(screen.getByText(/they are only useful as filters/i)).toBeInTheDocument()
  })

  it('opens the fields about the person when one of them is suggested', () => {
    renderStep({
      pendingDetections: [{ fieldKey: 'email_field', label: 'Email', proposedColumn: 'mail' }],
    })
    expect(screen.getByTestId('identity-row-email_field')).toHaveAttribute('data-suggested', 'true')
  })

  // Helper: a dummy pending detection forces expanded={true} on all CategoryCards
  const expandCards = { pendingDetections: [{ fieldKey: '_x', label: 'X', proposedColumn: '_x' }] }

  it('renders property cards for customProps', () => {
    renderStep({
      ...expandCards,
      form: {
        ...baseHookReturn.form,
        customProps: [
          { id: 'p1', name: 'Plan', path: 'traits.plan', type: 'string', category: 'user' },
        ],
      },
    })
    expect(screen.getByDisplayValue('Plan')).toBeInTheDocument()
  })

  it('groups props with same category into one card', () => {
    renderStep({
      ...expandCards,
      form: {
        ...baseHookReturn.form,
        customProps: [
          {
            id: 'p1',
            name: 'Session Duration',
            path: 'properties.session_duration',
            type: 'number',
            category: 'metrics',
          },
          {
            id: 'p2',
            name: 'Page Views',
            path: 'properties.page_views',
            type: 'number',
            category: 'metrics',
          },
        ],
      },
    })
    expect(screen.getByDisplayValue('Session Duration')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Page Views')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /add to metrics/i })).toHaveLength(1)
  })

  it('puts props with different categories in different cards', () => {
    renderStep({
      ...expandCards,
      form: {
        ...baseHookReturn.form,
        customProps: [
          { id: 'p1', name: 'Plan', path: 'traits.plan', type: 'string', category: 'user' },
          {
            id: 'p2',
            name: 'Session Duration',
            path: 'properties.session_duration',
            type: 'number',
            category: 'metrics',
          },
        ],
      },
    })
    expect(screen.getByDisplayValue('Plan')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Session Duration')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add to user/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add to metrics/i })).toBeInTheDocument()
  })

  it('says what a group holds before it opens', () => {
    renderStep({
      form: {
        ...baseHookReturn.form,
        customProps: [
          {
            id: 'p1',
            name: 'country',
            path: 'context.country',
            type: 'string',
            category: 'geography',
          },
          { id: 'p2', name: '', path: 'context.city', type: 'string', category: 'geography' },
        ],
      },
    })
    const group = screen.getByRole('button', { name: /geography/i })
    expect(group).toHaveAttribute('aria-expanded', 'false')
    expect(group).toHaveTextContent('country, city')
  })

  it('does not move a property while its name is typed', () => {
    renderStep({
      ...expandCards,
      form: {
        ...baseHookReturn.form,
        customProps: ['zone', 'city'].map((name) => ({
          id: name,
          name,
          path: `context.${name}`,
          type: 'string',
          category: 'geography',
        })),
      },
    })
    const names = screen.getAllByLabelText('Property name') as HTMLInputElement[]
    expect(names.map(({ value }) => value)).toEqual(['zone', 'city'])
  })

  it('renders props with no category in an "Other" card (collapsed by default)', async () => {
    renderStep({
      form: {
        ...baseHookReturn.form,
        customProps: [{ id: 'p1', name: 'Page URL', path: 'context.page.url', type: 'string' }],
      },
    })
    // The "Other" card header should be visible
    expect(screen.getByText('Other')).toBeInTheDocument()
    // Collapsed by default — expand it first
    await userEvent.click(screen.getByText('Other'))
    expect(screen.getByDisplayValue('Page URL')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add to other/i })).toBeInTheDocument()
  })

  it('shows save status', () => {
    renderStep({ upsert: { isPending: true, isSuccess: false, isError: false } })
    expect(screen.getByTestId('save-status')).toBeInTheDocument()
  })

  it('has no filter on the time, which is always in a question', () => {
    renderStep()
    const row = within(screen.getByTestId('field-row-timestampField'))
    expect(row.queryByRole('switch')).not.toBeInTheDocument()
  })

  it.each([
    [[], 'none so far'],
    [['Country'], 'only country so far'],
    [['Country', 'Device'], 'country and device'],
    [['Country', 'Device', 'Plan'], 'country and device'],
  ])('says which filters are in every question: %j', (labels, words) => {
    renderStep({ filters: labels.map((label) => ({ ref: label, label, icon: '' })) })
    expect(screen.getByText(/first two filters/)).toHaveTextContent(`${words}.`)
  })

  // ── Bug A: Filter toggle ──────────────────────────────────────────────────────

  it('calls toggleFilter with $user_id_field ref when filter toggle is clicked on required field row', async () => {
    const toggleFilter = vi.fn()
    renderStep({ toggleFilter, enabledFields: {} })
    // The userIdField row has value 'user_id' (from baseHookReturn.form.userIdField)
    await userEvent.click(screen.getByRole('switch', { name: 'Filter on User ID' }))
    expect(toggleFilter).toHaveBeenCalledWith('$user_id_field', 'User ID', 'Activity')
  })

  it('filter toggle on required field reflects filterEnabled=true when ref is in enabledFields', () => {
    renderStep({
      enabledFields: { $user_id_field: { label: 'User ID', icon: 'Activity' } },
    })
    expect(screen.getByRole('switch', { name: 'Filter on User ID' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'Filter on Event name' })).not.toBeChecked()
  })

  it('calls toggleFilter with prop.id as ref when filter toggle is clicked on a custom property row', async () => {
    const toggleFilter = vi.fn()
    renderStep({
      ...expandCards,
      toggleFilter,
      enabledFields: {},
      form: {
        ...baseHookReturn.form,
        customProps: [
          { id: 'abc-123', name: 'Plan', path: 'traits.plan', type: 'string', category: 'user' },
        ],
      },
    })
    await userEvent.click(screen.getByRole('switch', { name: 'Filter on Plan' }))
    expect(toggleFilter).toHaveBeenCalledWith('abc-123', 'Plan', 'CircleUserRound')
  })

  it('filter toggle calls toggleFilter with prop.id when filter is already enabled', async () => {
    const toggleFilter = vi.fn()
    renderStep({
      ...expandCards,
      toggleFilter,
      enabledFields: { p1: { label: 'Plan', icon: 'Activity' } },
      form: {
        ...baseHookReturn.form,
        customProps: [
          { id: 'p1', name: 'Plan', path: 'traits.plan', type: 'string', category: 'user' },
        ],
      },
    })
    await userEvent.click(screen.getByRole('switch', { name: 'Filter on Plan' }))
    // toggleFilter is called with prop.id (not path) as the ref
    expect(toggleFilter).toHaveBeenCalledWith('p1', 'Plan', 'CircleUserRound')
  })

  // ── Bug B: Add property ───────────────────────────────────────────────────────
  // addProp / onAddToCategory use setForm(prev => ...) to avoid stale-closure overwrites.
  // We call the updater with a representative prev state to verify the result.

  it('calls setForm with new prop when "Add property" header button is clicked', async () => {
    const setForm = vi.fn()
    renderStep({ setForm })
    await userEvent.click(screen.getByRole('button', { name: /add property/i }))
    expect(setForm).toHaveBeenCalled()
    const updater = setForm.mock.calls[0][0]
    const result = updater(baseHookReturn.form)
    expect(result.customProps).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: '', path: '', type: 'string' })])
    )
  })

  it('calls setForm with new prop when empty-state dashed card is clicked', async () => {
    const setForm = vi.fn()
    renderStep({ setForm })
    await userEvent.click(screen.getByText(/add your first event property/i))
    expect(setForm).toHaveBeenCalled()
    const updater = setForm.mock.calls[0][0]
    const result = updater(baseHookReturn.form)
    expect(result.customProps).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: '', path: '', type: 'string' })])
    )
  })

  it('calls setForm with new prop in correct category when "add to {category}" is clicked', async () => {
    const setForm = vi.fn()
    const prevForm = {
      ...baseHookReturn.form,
      customProps: [
        { id: 'p1', name: 'Plan', path: 'traits.plan', type: 'string', category: 'user' },
      ],
    }
    renderStep({ ...expandCards, setForm, form: prevForm })
    await userEvent.click(screen.getByRole('button', { name: /add to user/i }))
    expect(setForm).toHaveBeenCalled()
    const updater = setForm.mock.calls[0][0]
    const result = updater(prevForm)
    expect(result.customProps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: '', path: '', type: 'string', category: 'user' }),
      ])
    )
  })

  // ── Bug C: Category change → icon staleness ──────────────────────────────────

  it('calls setEnabledFields with updated icon when category changes for a prop with active filter', async () => {
    const setEnabledFields = vi.fn()
    // Prop p1 is in category 'user' (CircleUserRound) and has an active filter
    renderStep({
      ...expandCards,
      setEnabledFields,
      enabledFields: { p1: { label: 'Plan', icon: 'CircleUserRound' } },
      form: {
        ...baseHookReturn.form,
        customProps: ['p1', 'p2'].map((id) => ({
          id,
          name: 'Plan',
          path: 'traits.plan',
          type: 'string',
          category: 'user',
        })),
      },
    })
    await choose('Move all of User', 'Geography')
    // setEnabledFields must be called
    expect(setEnabledFields).toHaveBeenCalled()
    // Call the updater with the current enabledFields to verify the icon changed
    const updater = setEnabledFields.mock.calls[0][0]
    const result = updater({ p1: { label: 'Plan', icon: 'CircleUserRound' } })
    expect(result.p1.icon).toBe('Globe2')
  })

  it('calls setEnabledFields with updated icon when per-row category badge changes for a prop with active filter', async () => {
    const setEnabledFields = vi.fn()
    renderStep({
      ...expandCards,
      setEnabledFields,
      enabledFields: { p1: { label: 'City', icon: 'Globe2' } },
      form: {
        ...baseHookReturn.form,
        customProps: [
          { id: 'p1', name: 'City', path: 'context.city', type: 'string', category: 'geography' },
        ],
      },
    })
    await choose('Category of City', 'Metrics')
    // setEnabledFields must be called with the new icon
    expect(setEnabledFields).toHaveBeenCalled()
    const updater = setEnabledFields.mock.calls[0][0]
    const result = updater({ p1: { label: 'City', icon: 'Globe2' } })
    expect(result.p1.icon).toBe('BarChart2')
  })

  it('calls setForm with uncategorized prop when "add to Other" is clicked', async () => {
    const setForm = vi.fn()
    const prevForm = {
      ...baseHookReturn.form,
      customProps: [{ id: 'p1', name: 'Page URL', path: 'context.page.url', type: 'string' }],
    }
    renderStep({ setForm, form: prevForm })
    // Expand the "Other" card first (collapsed by default)
    await userEvent.click(screen.getByText('Other'))
    await userEvent.click(screen.getByRole('button', { name: /add to other/i }))
    expect(setForm).toHaveBeenCalled()
    const updater = setForm.mock.calls[0][0]
    const result = updater(prevForm)
    expect(result.customProps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: '', path: '', type: 'string', category: undefined }),
      ])
    )
  })

  it('renames the filter of a property with it', async () => {
    const setEnabledFields = vi.fn()
    renderStep({
      ...expandCards,
      setEnabledFields,
      form: {
        ...baseHookReturn.form,
        customProps: [{ id: 'p1', name: 'Pla', path: 'traits.plan', type: 'string' }],
      },
    })
    await userEvent.type(screen.getByLabelText('Property name'), 'n')
    const [plan, city] = [
      { label: 'Pla', icon: 'Activity' },
      { label: 'City', icon: 'Globe2' },
    ]
    expect(setEnabledFields.mock.calls[0][0]({ p1: plan, p2: city })).toEqual({
      p1: { ...plan, label: 'Plan' },
      p2: city,
    })
  })

  it('has one place for each category', async () => {
    renderStep({
      ...expandCards,
      form: {
        ...baseHookReturn.form,
        customProps: [{ id: 'p1', name: 'Plan', path: 'traits.plan', type: 'string' }],
      },
    })
    screen.getByRole('combobox', { name: 'Category of Plan' }).focus()
    await userEvent.keyboard('{Enter}')
    const options = await screen.findAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual([
      'Metrics',
      'Time',
      'Event',
      'User',
      'Geography',
      'Device',
      'Marketing',
      'Other',
    ])
  })

  it('says what kind of value a property has', async () => {
    const setForm = vi.fn()
    const form = {
      ...baseHookReturn.form,
      customProps: [{ id: 'p1', name: 'Price', path: 'properties.price', type: 'string' }],
    }
    renderStep({ ...expandCards, setForm, form })
    await choose('Type of Price', 'number')
    expect(setForm.mock.calls[0][0](form).customProps).toEqual([
      { ...form.customProps[0], type: 'number' },
    ])
  })

  it('removes a property', async () => {
    const setForm = vi.fn()
    const form = {
      ...baseHookReturn.form,
      customProps: ['Plan', 'Price'].map((name) => ({
        id: name,
        name,
        path: name,
        type: 'string',
      })),
    }
    renderStep({ ...expandCards, setForm, form })
    await userEvent.click(screen.getByRole('button', { name: 'Remove Plan' }))
    expect(setForm.mock.calls[0][0](form).customProps).toEqual([form.customProps[1]])
  })

  it.each([
    ['read', { detect: { isPending: false, error: new Error('No such table') } }],
    ['saved', { upsert: { isError: true, error: new Error('No such table') } }],
    ['saved', { upsertFilter: { isError: true, error: new Error('No such table') } }],
  ])('says why the columns could not be %s', (_, failure) => {
    renderStep(failure)
    expect(screen.getByRole('alert')).toHaveTextContent('No such table')
  })

  describe('when the columns of the events are known', () => {
    const COLUMNS = ['USER_ID', 'event_name', 'created_at', 'traits', 'country']
    const withProperty = (path: string) => ({
      form: {
        ...baseHookReturn.form,
        customProps: [{ id: 'p1', name: 'plan', path, type: 'string', category: 'user' }],
      },
    })
    const columnOf = (label: string) => screen.getByRole('button', { name: new RegExp(label) })

    it('offers them, without looking for anything first', async () => {
      renderStep({}, COLUMNS)
      await userEvent.click(columnOf('^User ID:'))
      expect(await screen.findByRole('option', { name: 'country' })).toBeInTheDocument()
    })

    it('says which one the events do not have, and shows where it is used', () => {
      renderStep(withProperty('traits_plan'), COLUMNS)
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Your events have no column called “traits_plan”. Choose another one, or remove what uses it.'
      )
      expect(columnOf('^Column of plan:')).toHaveAccessibleDescription('not in your events')
    })

    it('says it of a required field', () => {
      renderStep({}, ['event_name', 'created_at'])
      expect(columnOf('^User ID:')).toHaveAccessibleDescription('not in your events')
      expect(columnOf('^Event name:')).toHaveAccessibleDescription('mapped')
    })

    it('knows what is inside a column', () => {
      renderStep(withProperty('traits.plan'), COLUMNS)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('takes no other name', async () => {
      renderStep({}, COLUMNS)
      await userEvent.click(columnOf('^User ID:'))
      await userEvent.keyboard('zip_code')
      expect(await screen.findByText('Your events have no column “zip_code”.')).toBeInTheDocument()
      expect(screen.queryByRole('option')).not.toBeInTheDocument()
      await userEvent.clear(screen.getByRole('combobox'))
      await userEvent.keyboard('traits.id')
      expect(await screen.findByRole('option')).toHaveTextContent('Use "traits.id"')
    })
  })

  it('goes on to the next step', async () => {
    const { onNext } = renderStep()
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onNext).toHaveBeenCalled()
  })

  describe('when somebody leaves suggestions behind', () => {
    const PENDING = [{ fieldKey: 'userIdField', label: 'User ID', proposedColumn: 'uid' }]

    function leave(overrides = {}) {
      const blocker = { state: 'blocked', proceed: vi.fn(), reset: vi.fn() }
      vi.mocked(useBlocker).mockReturnValueOnce(blocker as unknown as ReturnType<typeof useBlocker>)
      renderStep({ pendingDetections: PENDING, ...overrides })
      const dialog = within(screen.getByTestId('leave-guard-dialog'))
      return {
        ...blocker,
        click: (name: string) => userEvent.click(dialog.getByRole('button', { name })),
      }
    }

    it('lets them stay', async () => {
      const { click, reset, proceed } = leave()
      await click('Stay and review')
      expect(reset).toHaveBeenCalled()
      expect(proceed).not.toHaveBeenCalled()
    })

    it('forgets the suggestions if they leave anyway', async () => {
      const setPendingDetections = vi.fn()
      const { click, proceed } = leave({ setPendingDetections })
      await click('Leave anyway')
      expect(setPendingDetections).toHaveBeenCalledWith([])
      expect(proceed).toHaveBeenCalled()
    })

    it('accepts them all on the way', async () => {
      const acceptAllDetections = vi.fn()
      const { click, proceed } = leave({ acceptAllDetections })
      await click('Accept all & continue')
      expect(acceptAllDetections).toHaveBeenCalled()
      expect(proceed).toHaveBeenCalled()
    })
  })
})
