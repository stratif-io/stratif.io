import { FLAGS, type IconName } from '@stratif-io/design-system'
import type { Property } from './conditions'

/** What the values of the properties that every tool has look like. The first that fits wins. */
type Looks = [IconName, RegExp][]

const BROWSERS: Looks = [
  ['logos/edge', /edg/],
  ['logos/opera', /opera/],
  ['logos/brave', /brave/],
  ['logos/vivaldi', /vivaldi/],
  ['logos/duckduckgo', /duckduck/],
  ['logos/firefox', /firefox|fxios/],
  ['logos/facebook', /facebook/],
  ['logos/instagram', /instagram/],
  ['logos/android', /^android/],
  ['logos/chrome', /chrom|crios/],
  ['logos/safari', /safari|^ios/],
]

const SYSTEMS: Looks = [
  ['logos/apple', /mac|os ?x|darwin|^(i|ipad|iphone|tv|watch) ?os/],
  ['logos/windows', /windows|^win/],
  ['logos/android', /android/],
  ['logos/chrome', /chrom/],
  ['logos/ubuntu', /ubuntu/],
  ['logos/linux', /linux|debian|fedora/],
  ['web', /^web/],
]

const DEVICES: Looks = [
  ['tablet', /tablet|ipad/],
  ['phone', /mobile|phone/],
  ['laptop', /laptop|notebook/],
  ['computer', /desktop|computer|ordinateur|^pc$|^mac/],
  ['tv', /\btv\b|smarttv|television/],
  ['console', /console|playstation|xbox|nintendo/],
  ['watch', /watch|wearable/],
  ['robot', /bot|crawler|spider/],
]

const SITES: Looks = [
  ['logos/gmail', /gmail|mail\.google|android\.gm$/],
  ['logos/google', /\bgoogle\b/],
  ['logos/github', /\bgithub(?!\.io)\b/],
  ['logos/gitlab', /\bgitlab(?!\.io)\b/],
  ['logos/linkedin', /linkedin|\blnkd\b/],
  ['logos/facebook', /facebook|\bfb\b/],
  ['logos/instagram', /instagram/],
  ['logos/x', /twitter|^(t\.co|x|x\.com)$/],
  ['logos/youtube', /youtu\.?be/],
  ['logos/reddit', /reddit/],
  ['logos/ycombinator', /ycombinator|hacker ?news/],
  ['logos/producthunt', /product ?hunt/],
  ['logos/stackoverflow', /stack ?overflow/],
  ['logos/bing', /\bbing\b/],
  ['logos/duckduckgo', /duckduck/],
  ['logos/openai', /chatgpt|openai/],
  ['logos/claude', /\bclaude\b/],
  ['logos/perplexity', /perplexity/],
  ['logos/slack', /\bslack\b/],
  ['logos/teams', /\bteams\b/],
  ['logos/discord', /discord/],
  ['logos/telegram', /telegram|^t\.me$/],
  ['logos/whatsapp', /whatsapp|^wa\.me$/],
  ['logos/notion', /\bnotion\b/],
  ['logos/medium', /\bmedium\b/],
  ['logos/mastodon', /mastodon/],
  ['logos/bluesky', /bluesky|\bbsky\b/],
  ['logos/tiktok', /tiktok/],
  ['logos/pinterest', /pinterest/],
  ['mail', /mail|newsletter/],
]

/** The countries by their code, and by their names in English and in French. */
const COUNTRIES = new Map([
  ...['en', 'fr'].flatMap((language) => {
    const names = new Intl.DisplayNames(language, { type: 'region' })
    return FLAGS.map((code) => [names.of(code.toUpperCase())!.toLowerCase(), code] as const)
  }),
  ...FLAGS.map((code) => [code, code] as const),
  // What warehouses say too.
  ['uk', 'gb'],
  ['usa', 'us'],
  ['great britain', 'gb'],
  ['united states of america', 'us'],
  ['czech republic', 'cz'],
  ['hong kong', 'hk'],
  ['russian federation', 'ru'],
  ['turkey', 'tr'],
])

const flagOf = (value: string): IconName | undefined =>
  COUNTRIES.has(value) ? `flags/${COUNTRIES.get(value)!}` : undefined
const among = (looks: Looks) => (value: string) => looks.find(([, says]) => says.test(value))?.[0]

/** How warehouses call what every tool has, its icon, and the ones of the values we know. */
const STANDARD: {
  called: RegExp
  icon: IconName
  look?: (value: string) => IconName | undefined
}[] = [
  { called: /lang|locale/i, icon: 'language' },
  { called: /screen|viewport/i, icon: 'screen' },
  { called: /country|(^|_)pays(_|$)/i, icon: 'country', look: flagOf },
  { called: /browser/i, icon: 'browser', look: among(BROWSERS) },
  {
    called: /(^|[^a-z])os([^a-z]|$)|operating_system|platform/i,
    icon: 'system',
    look: among(SYSTEMS),
  },
  { called: /device/i, icon: 'device', look: among(DEVICES) },
  { called: /referr?(er|ing)|(^|[^e])source/i, icon: 'site', look: among(SITES) },
  { called: /page|path|url/i, icon: 'page' },
  { called: /host|domain/i, icon: 'web' },
]
/** The icon of the others, by kind. */
const KINDS: Record<string, IconName> = {
  device: 'device',
  event: 'event',
  geography: 'place',
  marketing: 'campaign',
  time: 'time',
  user: 'person',
}
const DETAILS = /version|id$/i // of a browser, of a device: nothing that has a logo
const NOTHING = /^\(?(|none|null|direct|unknown|not set)\)?$/

const standardOf = (name: string) => STANDARD.find(({ called }) => called.test(name))

/** What a property looks like, in a menu. */
export const lookOf = ({ name, category }: Pick<Property, 'name' | 'category'>): IconName =>
  standardOf(name)?.icon ?? KINDS[category] ?? 'property'

/** The flag, the logo or the shape of a value, when its property is one that everybody has. */
export function iconOf({ name }: Pick<Property, 'name'>, value: unknown): IconName | undefined {
  const { icon, look } = standardOf(name) ?? {}
  if (!look || DETAILS.test(name)) return undefined
  // "https://github.com/stratif-io" is on github.com
  const said = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z-]+:\/\/([^/]*).*/, '$1')
  return NOTHING.test(said) ? 'nothing' : (look(said) ?? icon)
}
