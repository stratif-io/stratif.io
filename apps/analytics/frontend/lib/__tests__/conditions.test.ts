import { describe, expect, it } from 'vitest'
import {
  allOf,
  conditionsOf,
  propertiesFrom,
  saidValues,
  valueName,
  withCondition,
} from '../conditions'

const country = { name: 'country', label: 'country', category: 'geography' }
const device = { name: 'device_type', label: 'device', category: 'device' }
const plan = { name: 'plan', label: 'plan', category: 'other' }
const browser = { name: 'browser', label: 'browser', category: 'device' }
const referrer = { name: 'referrer', label: 'referrer', category: 'marketing' }
const event = { name: 'event_name', label: 'event', category: 'event' }
const person = { name: 'user_id', label: 'person', category: 'user' }

describe('propertiesFrom', () => {
  const dimensions = [
    { value: 'week', label: 'Week' },
    { value: 'event_name', label: 'Event Name' },
    { value: 'device_type', label: 'Device Type' },
    { value: 'plan', label: 'Plan', category: 'marketing' },
  ]

  it('leaves the time out, and finds the kind of each property', () => {
    expect(propertiesFrom({ dimensions })).toEqual([
      event,
      { name: 'device_type', label: 'device type', category: 'device' },
      { name: 'plan', label: 'plan', category: 'marketing' },
    ])
  })

  it('writes a name the way people do', () => {
    const named = (label: string) =>
      propertiesFrom({ dimensions: [{ value: 'any', label }] })[0].label
    expect(['Device Type', 'Os', 'Utm Source', 'MRR'].map(named)).toEqual([
      'device type',
      'OS',
      'UTM source',
      'MRR',
    ])
  })

  it('takes the name chosen for a filter', () => {
    const properties = propertiesFrom({
      dimensions,
      custom: [{ id: 'abc', name: 'device_type' }],
      filters: [{ ref: 'abc', label: 'Device' }],
    })
    expect(properties[1]).toEqual({ ...device, id: 'abc', filter: 0 })
  })
})

describe('a condition in the sentence', () => {
  it.each([
    [country, [], 'in', 'all countries'],
    [device, [], 'on', 'all devices'],
    [plan, [], 'with', 'any plan'],
    [referrer, [], 'from', 'any referrer'],
    [country, ['France'], 'in', 'France'],
    [country, ['France', 'Germany'], 'in', 'France or Germany'],
    [country, ['France', 'Germany', 'Spain'], 'in', '3 countries'],
    [plan, ['Team'], 'with plan', 'Team'],
    [event, ['Signed up'], 'only', 'Signed up'],
    [person, ['miles_ellison'], 'by', 'miles_ellison'],
    [country, ['FR'], 'in', 'France'],
    [country, ['US', 'NL'], 'in', 'the United States or the Netherlands'],
    // From right to left: it keeps its order between two marks that nobody sees.
    [plan, ['פרו'], 'with plan', '\u2068פרו\u2069'],
  ])('%j is %j: "%s %s"', (property, values, before, words) => {
    expect(saidValues(property, values)).toEqual({ before, words })
  })

  it.each([
    ['country', 'countries'],
    ['day', 'days'],
    ['OS', 'OSes'],
    ['branch', 'branches'],
  ])('more than one %s are %s', (label, words) => {
    expect(allOf(label)).toBe(`all ${words}`)
  })
})

describe('the conditions of a question', () => {
  const properties = [
    { ...country, id: 'abc', filter: 0 },
    { ...device, id: 'def', filter: 1 },
    { ...referrer, filter: 2 },
    plan,
  ]

  it('always shows the first two filters, then what has a value', () => {
    expect(conditionsOf(properties, { plan: 'Team|Pro' })).toEqual([
      { property: properties[0], values: [] },
      { property: properties[1], values: [] },
      { property: plan, values: ['Team', 'Pro'] },
    ])
  })

  it('reads the addresses that name a property by its id', () => {
    expect(conditionsOf(properties, { abc: 'France' })[0].values).toEqual(['France'])
  })

  it('writes a condition under one name only', () => {
    expect(
      withCondition({ abc: 'France', plan: 'Team' }, properties[0], ['Spain', 'Italy'])
    ).toEqual({ country: 'Spain|Italy', plan: 'Team' })
  })

  it('forgets a condition without values', () => {
    expect(withCondition({ country: 'France' }, properties[0], [])).toEqual({})
  })
})

describe('valueName', () => {
  const day = { name: 'day_of_week', label: 'day of the week', category: 'time' }

  it.each([
    [plan, 'Team', 'Team'],
    [plan, null, 'no plan'],
    [plan, '', 'no plan'],
    [referrer, null, 'direct or unknown'],
    [{ ...referrer, name: 'initial_referring_domain' }, '', 'direct or unknown'],
    [{ ...plan, name: 'referral_code', label: 'referral code' }, null, 'no referral code'],
    [day, 0, 'Sunday'],
    [{ ...day, name: 'hour' }, 9, '9:00'],
    [country, 'FR', 'France'],
    [{ ...country, name: 'billing_country' }, 'UK', 'United Kingdom'],
    [country, 'France', 'France'],
    [country, 'XX', 'XX'],
    [plan, 'FR', 'FR'],
    [browser, 'chrome', 'Chrome'],
    [browser, 'crios', 'Chrome (iOS)'],
    [browser, 'Netscape', 'Netscape'],
    [plan, 'chrome', 'chrome'],
  ])('reads %o %s as %s', (property, value, name) => {
    expect(valueName(property, value)).toBe(name)
  })
})
