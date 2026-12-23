import { createContext } from "react";
import { MONTH } from "@/model/audience";
import type { People } from "@/model/people";
import type { Lives, Whales } from "@/model/personas";
import { deepest, type Today } from "./today";

/** What a formula counts among people, and where it is in the circuit. */
export const LIGHTS = {
  joined: {
    who: "New users: those who have just come in.",
    where: "They enter by the left.",
  },
  daily: {
    who: "DAU: everyone who came that day.",
    where: "It is the green band.",
  },
  monthly: {
    who: "MAU: everyone seen in the last 30 days.",
    where: "They are all above the red line.",
  },
  stickiness: {
    who: "Stickiness: those who came that day, out of those seen in 30 days.",
    where: "The green band, out of all above the red line.",
  },
  churn: {
    who: "Churn: those who left for good that day.",
    where: "Only the simulator knows it: nothing shows in their data.",
  },
  survival: {
    who: "Survival: those who have not left for good.",
    where:
      "Only the simulator knows it: some of the others are above the line.",
  },
  retention: {
    who: "Retention: those who came that day, out of everyone.",
    where: "It is the green band.",
  },
  whales: {
    who: "Whales: the few who have reached the last step the most.",
    where: "Those who are lost still count for what they did.",
  },
  converted: {
    who: "Conversion: they reached the last step that day.",
    where: "They are all in the green band.",
  },
};
export type Light = keyof typeof LIGHTS;

interface Crowd {
  people: People;
  lives: Lives;
  today: Today;
  whales: Whales | null;
}

/** 1 for a person who is counted, 0.4 for one it is compared with, or 0. */
export function lightOf(
  light: Light,
  { people, lives, today, whales }: Crowd,
  i: number,
  column: number,
): number {
  const { joined, gone, days } = people;
  if (column < joined[i]) return 0;
  const since = lives.since[i * days + column];
  const steps = today.reached.length;
  switch (light) {
    case "joined":
      return Number(column === joined[i]);
    case "daily":
    case "retention":
      return Number(since === 0);
    case "monthly":
      return Number(since < MONTH);
    case "stickiness":
      return since === 0 ? 1 : since < MONTH ? 0.4 : 0;
    case "churn":
      return Number(column === gone[i]);
    case "survival":
      return Number(column < gone[i]);
    case "whales":
      return Number(whales !== null && whales.from[i] <= column);
    case "converted":
      return Number(
        today.sessions.get(i)?.some((s) => deepest(s) === steps - 1) ?? false,
      );
  }
}

interface Lighting {
  light: Light | null;
  /** While the pointer is on it. */
  point: (light: Light | null) => void;
  /** Until it is clicked again. */
  pin: (light: Light) => void;
  /** Whether the person we follow is counted. */
  countsThem: (light: Light) => boolean;
}
export const Lighting = createContext<Lighting | null>(null);
