import { count, percent } from '@stratif-io/design-system'
import { duration } from '@/lib/words'
import type { MissionControlMetrics, SchemaConfig } from '@/types'

type Settings = Partial<
  Pick<
    SchemaConfig,
    'session_timeout_minutes' | 'resurrection_window_days' | 'power_user_threshold_days'
  >
>

export interface Measure {
  /** What the server calls it. */
  key: keyof MissionControlMetrics
  name: string
  group: string
  /** What it counts in the period, or in a week, with the settings of the connection. */
  says: (settings: Settings, span: string) => string
  format: (value: number) => string
  /** It goes up by points, not by percents. */
  isShare?: boolean
  /** It means nothing for less than that. */
  shortest?: 'day' | 'week'
  /** It looks at the days before the period: it means nothing without a start. */
  needsStart?: boolean
  /** It waits for those of the unit before: until this one is over, they all seem gone. */
  needsWhole?: boolean
  /** It is about everybody who came: they are the people behind a point of its curve. */
  isOfAll?: boolean
}

const average = (value: number) => value.toFixed(1)
const share = (value: number) => percent(value, 1)
const away = ({ resurrection_window_days = 30 }: Settings) => resurrection_window_days

const SIZE = 'How many'
const VISITS = 'What they do'
const MOVES = 'Who comes and goes'
const HABIT = 'How often'

/** In the order of their tabs. */
export const MEASURES: Measure[] = [
  {
    key: 'unique_users',
    name: 'People',
    group: SIZE,
    says: () => 'Everybody who did something, counted once.',
    format: count,
    isOfAll: true,
  },
  {
    key: 'total_events',
    name: 'Events',
    group: SIZE,
    says: () => 'Everything they did.',
    format: count,
    isOfAll: true,
  },
  {
    key: 'wau',
    name: 'WAU',
    group: SIZE,
    says: (_, span) => `People here in the seven days that end with the ${span}.`,
    format: count,
    shortest: 'day',
  },
  {
    key: 'total_sessions',
    name: 'Visits',
    group: VISITS,
    says: ({ session_timeout_minutes = 30 }) =>
      `Events that follow each other. A visit ends after ${session_timeout_minutes} quiet minutes.`,
    format: count,
    isOfAll: true,
  },
  {
    key: 'avg_session_duration_sec',
    name: 'Time per visit',
    group: VISITS,
    says: () => 'From the first event of a visit to its last one, on average.',
    format: duration,
    isOfAll: true,
  },
  {
    key: 'avg_events_per_session',
    name: 'Events per visit',
    group: VISITS,
    says: () => 'How much people do in one visit, on average.',
    format: average,
    isOfAll: true,
  },
  {
    key: 'new_users',
    name: 'New people',
    group: MOVES,
    says: (_, span) => `Their very first event is in the ${span}.`,
    format: count,
    shortest: 'day',
  },
  {
    key: 'returning_users',
    name: 'Returning people',
    group: MOVES,
    says: (settings, span) => `Already here in the ${away(settings)} days before the ${span}.`,
    format: count,
    shortest: 'day',
    needsStart: true,
  },
  {
    key: 'resurrected_users',
    name: 'Back after a break',
    group: MOVES,
    says: (settings) => `Here again after more than ${away(settings)} days away.`,
    format: count,
    shortest: 'day',
    needsStart: true,
  },
  {
    key: 'churned_users',
    name: 'People who left',
    group: MOVES,
    says: (_, span) => `Here in the ${span} before, and not in this one.`,
    format: count,
    shortest: 'day',
    needsStart: true,
    needsWhole: true,
  },
  {
    key: 'avg_active_days',
    name: 'Days per person',
    group: HABIT,
    says: (_, span) => `On how many different days of the ${span} each person came, on average.`,
    format: average,
    shortest: 'week',
  },
  {
    key: 'power_users',
    name: 'Power users',
    group: HABIT,
    says: ({ power_user_threshold_days = 4 }, span) =>
      `People who came on at least ${power_user_threshold_days} different days of the ${span}.`,
    format: count,
    shortest: 'week',
  },
  {
    key: 'retention_rate',
    name: 'Retention rate',
    group: HABIT,
    says: (_, span) => `Of the people here in the ${span} before, the share that came again.`,
    format: share,
    isShare: true,
    shortest: 'day',
    needsStart: true,
    needsWhole: true,
  },
  {
    key: 'dau_mau_ratio',
    name: 'DAU / MAU',
    group: HABIT,
    says: () => 'People here on an average day, out of those here in the last 30 days.',
    format: share,
    isShare: true,
    shortest: 'day',
    needsStart: true,
  },
]
