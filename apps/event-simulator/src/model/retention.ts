/**
 * A user stays until they leave for good, and is active on a share of the days
 * they stay. Each user has their own daily chance of leaving, drawn from a Beta
 * distribution: the shifted beta-geometric model of Fader and Hardie.
 */
export interface RetentionSettings {
  /** Share of new users who leave after the first day. */
  leaveFirstDay: number;
  /** How different users are: 0, all alike. Near 1, all or nothing. Below 1. */
  difference: number;
  /** Share of days on which a user who stays is active. */
  activity: number;
}

/** Share of the users still here on `day` who leave before the next one. */
export function leavingAfter(settings: RetentionSettings, day: number): number {
  const { leaveFirstDay, difference } = settings;
  const alike = 1 - difference;
  return (leaveFirstDay * alike) / (alike + difference * day);
}

/** Share of the users who have not left, from day 0 to day `days`. */
export function staying(settings: RetentionSettings, days: number): number[] {
  const shares = [1];
  for (let day = 0; day < days; day++) {
    shares.push(shares[day] * (1 - leavingAfter(settings, day)));
  }
  return shares;
}

/** Share of the users active on each day. Everyone is on day 0. */
export function retention(settings: RetentionSettings, days: number): number[] {
  return staying(settings, days).map((share, day) =>
    day === 0 ? 1 : share * settings.activity,
  );
}
