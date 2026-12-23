import type { Effect, Moment } from "@/model/moments";

interface Look {
  /** What its strength is called. */
  strength: string;
  max: number;
  step: number;
  display: (strength: number) => string;
  /** What happened, from the strength of the effect. */
  name: (strength: number) => string;
}

const times = (strength: number) => `× ${strength}`;

export const EFFECTS: Record<Effect, Look> = {
  arrivals: {
    strength: "New users",
    max: 10,
    step: 0.05,
    display: times,
    name: (strength) =>
      strength === 0
        ? "Off the market"
        : strength < 1
          ? "Fewer arrivals"
          : "Campaign",
  },
  newcomers: {
    strength: "Day-1 churn of newcomers",
    max: 3,
    step: 0.05,
    display: times,
    name: (strength) =>
      strength <= 1 ? "Better onboarding" : "Wrong audience",
  },
  activity: {
    strength: "Usage frequency",
    max: 3,
    step: 0.05,
    display: times,
    name: (strength) =>
      strength < 0.2 ? "Outage" : strength < 1 ? "Less usage" : "New habit",
  },
  leaving: {
    strength: "Leave each day",
    max: 0.3,
    step: 0.005,
    display: (strength) => `${(strength * 100).toFixed(1)}%`,
    name: () => "Exodus",
  },
};

export const nameOf = ({ effect, strength }: Moment) =>
  EFFECTS[effect].name(strength);

const FOR_EVER = Infinity;

/** What can be added, in a story of a year, as many moments as it takes. */
const KINDS: Record<string, Omit<Moment, "day">[]> = {
  Campaign: [{ effect: "arrivals", days: 14, strength: 4 }],
  "Badly targeted campaign": [
    { effect: "arrivals", days: 14, strength: 4 },
    { effect: "newcomers", days: 14, strength: 2.5 },
  ],
  Outage: [{ effect: "activity", days: 7, strength: 0 }],
  Exodus: [{ effect: "leaving", days: 14, strength: 0.03 }],
  "Better onboarding": [{ effect: "newcomers", days: FOR_EVER, strength: 0.5 }],
  "New habit": [{ effect: "activity", days: FOR_EVER, strength: 1.3 }],
};

export const KIND_NAMES = Object.keys(KINDS);

/** Longer in a longer story, or nobody would see it. */
export const momentsOf = (kind: string, day: number, days: number): Moment[] =>
  KINDS[kind].map((moment) => ({
    ...moment,
    day,
    days: Math.max(
      1,
      Math.min(days - day, Math.round((moment.days * days) / 365)),
    ),
  }));
