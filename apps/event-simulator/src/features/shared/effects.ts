import type { Effect, Moment } from "@/model/moments";
import { DAYS } from "./useDays";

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

const FOR_EVER = DAYS + 1;

/** What can be added, as many moments as it takes. */
export const KINDS: Record<string, Omit<Moment, "day">[]> = {
  Campaign: [{ effect: "arrivals", days: 5, strength: 3 }],
  "Badly targeted campaign": [
    { effect: "arrivals", days: 5, strength: 3 },
    { effect: "newcomers", days: 5, strength: 2.5 },
  ],
  Outage: [{ effect: "activity", days: 2, strength: 0 }],
  Exodus: [{ effect: "leaving", days: 5, strength: 0.05 }],
  "Better onboarding": [{ effect: "newcomers", days: FOR_EVER, strength: 0.5 }],
  "New habit": [{ effect: "activity", days: FOR_EVER, strength: 1.3 }],
};
