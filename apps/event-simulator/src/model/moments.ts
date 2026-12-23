import type { RetentionSettings } from "./retention";

/** What a moment changes, while it lasts. */
export type Effect =
  /** Multiplies new users. */
  | "arrivals"
  /** Multiplies the day-1 churn of those who sign up. */
  | "newcomers"
  /** Multiplies the usage frequency of everyone. */
  | "activity"
  /** Share of all users who leave, each day, besides the usual churn. */
  | "leaving";

export interface Moment {
  effect: Effect;
  day: number;
  days: number;
  strength: number;
}

/** Settings that change from one day to the other. */
export interface CalendarSettings extends RetentionSettings {
  /** Usage frequency on weekends, compared with weekdays. */
  weekend: number;
  moments: Moment[];
}

function strengths(moments: Moment[], effect: Effect, day: number): number[] {
  return moments
    .filter(
      (moment) =>
        moment.effect === effect &&
        day >= moment.day &&
        day < moment.day + moment.days,
    )
    .map((moment) => moment.strength);
}

const product = (factors: number[]) => factors.reduce((a, b) => a * b, 1);

export const arrivalsFactor = (moments: Moment[], day: number) =>
  product(strengths(moments, "arrivals", day));

/** Retention settings of the users who sign up on `day`. */
export function cohortSettings(
  settings: CalendarSettings,
  day: number,
): RetentionSettings {
  const factor = product(strengths(settings.moments, "newcomers", day));
  return {
    ...settings,
    leaveFirstDay: Math.min(1, settings.leaveFirstDay * factor),
  };
}

/** Chance that a user who stays is active on `day`. Day 0 is a Monday. */
export function activityOn(settings: CalendarSettings, day: number): number {
  const weekend = day % 7 >= 5 ? settings.weekend : 1;
  const factor = product(strengths(settings.moments, "activity", day));
  return Math.min(1, settings.activity * weekend * factor);
}

/** Chance that a moment makes a user leave on `day`, whoever they are. */
export const leavingOn = (moments: Moment[], day: number) =>
  1 - product(strengths(moments, "leaving", day).map((share) => 1 - share));
