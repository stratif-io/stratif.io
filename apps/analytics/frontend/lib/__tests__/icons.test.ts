import { LOGOS } from '@stratif-io/design-system'
import { describe, expect, it } from 'vitest'
import { iconOf, lookOf } from '../icons'
import source from '../icons?raw'

const property = (name: string) => ({ name, label: name, category: 'other' })

describe('the icon of a value', () => {
  it.each([
    ['FR', 'flags/fr'],
    ['fr', 'flags/fr'],
    ['France', 'flags/fr'],
    ['UK', 'flags/gb'],
    ['USA', 'flags/us'],
    ['Allemagne', 'flags/de'],
    ['Atlantis', 'country'],
  ])('the country %s is %s', (value, icon) => {
    expect(iconOf(property('country'), value)).toBe(icon)
  })

  it.each([
    ['Chrome Mobile', 'logos/chrome'],
    ['crios', 'logos/chrome'],
    ['edge-chromium', 'logos/edge'],
    ['Mobile Safari', 'logos/safari'],
    ['ios', 'logos/safari'],
    ['fxios', 'logos/firefox'],
    ['Samsung Internet', 'browser'],
  ])('the browser %s is %s', (value, icon) => {
    expect(iconOf(property('browser'), value)).toBe(icon)
  })

  it.each([
    ['Windows 10', 'logos/windows'],
    ['Mac OS', 'logos/apple'],
    ['Darwin', 'logos/apple'],
    ['iPadOS', 'logos/apple'],
    ['Android OS', 'logos/android'],
    ['Chrome OS', 'logos/chrome'],
    ['Ubuntu', 'logos/ubuntu'],
    ['Linux', 'logos/linux'],
    ['BeOS', 'system'],
  ])('the system %s is %s', (value, icon) => {
    expect(iconOf(property('os'), value)).toBe(icon)
  })

  it.each([
    ['mobile', 'phone'],
    ['Smartphone', 'phone'],
    ['Tablet', 'tablet'],
    ['laptop', 'laptop'],
    ['Desktop', 'computer'],
    ['Smart TV', 'tv'],
    ['fridge', 'device'],
  ])('the device %s is %s', (value, icon) => {
    expect(iconOf(property('device_type'), value)).toBe(icon)
  })

  it.each([
    ['www.google.co.uk', 'logos/google'],
    ['mail.google.com', 'logos/gmail'],
    ['com.google.android.gm', 'logos/gmail'],
    ['https://github.com/stratif-io', 'logos/github'],
    ['someone.github.io', 'site'],
    ['l.facebook.com', 'logos/facebook'],
    ['t.co', 'logos/x'],
    ['netflix.com', 'site'],
    ['chatgpt.com', 'logos/openai'],
    ['news.ycombinator.com', 'logos/ycombinator'],
    ['newsletter', 'mail'],
  ])('the referrer %s is %s', (value, icon) => {
    expect(iconOf(property('referrer'), value)).toBe(icon)
  })

  it.each(['country', 'browser', 'os', 'device', 'referrer'])('there is one for no %s', (name) => {
    expect(iconOf(property(name), null)).toBe('nothing')
  })

  it.each([
    ['plan', 'Team'],
    ['browser_version', '143.0'],
    ['utm_medium', 'medium'],
    ['event_name', 'Opened Chrome'],
    ['browser_language', 'en-US'],
    ['referral_code', 'A1B2'],
    ['resource_type', 'file'],
  ])('%s is not something that has icons', (name, value) => {
    expect(iconOf(property(name), value)).toBeUndefined()
  })
})

it('has a file for each logo, and a use for each file', () => {
  const used = [...source.matchAll(/'logos\/(\w+)'/g)].map(([, name]) => name)
  expect([...new Set(used)].sort()).toEqual([...LOGOS].sort())
})

describe('the icon of a property', () => {
  it.each([
    ['event_name', 'event', 'event'],
    ['user_id', 'user', 'person'],
    ['page_title', 'other', 'page'],
    ['hostname', 'other', 'web'],
    ['referrer', 'marketing', 'site'],
    ['utm_campaign', 'marketing', 'campaign'],
    ['country', 'geography', 'country'],
    ['city', 'geography', 'place'],
    ['language', 'other', 'language'],
    ['device_type', 'device', 'device'],
    ['browser_version', 'device', 'browser'],
    ['os', 'device', 'system'],
    ['screen', 'device', 'screen'],
    ['hour', 'time', 'time'],
    ['plan', 'user', 'person'],
    ['price', 'other', 'property'],
  ])('%s, of the kind %s, is %s', (name, category, icon) => {
    expect(lookOf({ name, category })).toBe(icon)
  })
})
