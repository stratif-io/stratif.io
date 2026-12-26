/** One small story, told by every figure of the catalogue. */
import type { ComponentProps } from "react";
import type {
  Bars,
  Cohort,
  FlowStep,
  HillPoint,
  ThreadPart,
  WayNode,
} from "@stratif-io/design-system";

export const WEEKS = ["Nov 2", "Nov 9", "Nov 16", "Nov 23", "Nov 30", "Dec 7"];
export const WEEKS_IN_FULL = WEEKS.map((week) => `week of ${week}`);

/** From the most common to the rarest: the rank gives the colour. */
export const EVENTS = [
  { name: "Completed task", values: [6100, 6500, 6700, 7100, 7700, 8000] },
  { name: "Added task", values: [5000, 5400, 5700, 6100, 6400, 6600] },
  { name: "Left comment", values: [3700, 3900, 4100, 4400, 4600, 4800] },
  { name: "Signed up", values: [360, 370, 380, 390, 400, 405] },
];

/** Events by plan. One week, the trials did much more than usual. */
export const PLANS = [
  { name: "Team", values: [2400, 2500, 2550, 2700, 2900, 1200] },
  { name: "Free", values: [1800, 1900, 2000, 2050, 2100, 900] },
  { name: "Trial", values: [300, 320, 310, 1650, 340, 150] },
  { name: "Education", values: [90, 110, 120, 100, 130, 60] },
];

const WORK = [0.2, 0.22, 0.21, 0.19, 0.16, 0.01, 0.01]; // from Monday to Sunday

/** The same, day by day, over twelve weeks. */
export const PLANS_BY_DAY = PLANS.map(({ name, values }) => ({
  name,
  values: Array.from({ length: 84 }, (_, day) =>
    Math.round(values[Math.floor(day / 14)] * WORK[day % 7]),
  ),
}));
export const DATES = PLANS_BY_DAY[0].values.map((_, day) =>
  new Date(2026, 8, 14 + day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  }),
);

export const PEOPLE = [2299, 2353, 2370, 2429, 2599, 2669];
export const PEOPLE_BEFORE = [1510, 1560, 1602, 1655, 1698, 1732];

/** Who is there each week, and who is not any more. */
export const LIFECYCLE = [
  { name: "Here again", values: [980, 1040, 1120, 1190, 1260, 1330] },
  { name: "Back", values: [210, 230, 225, 260, 280, 290] },
  { name: "New", values: [402, 398, 415, 421, 440, 452] },
  { name: "Gone", values: [-340, -350, -330, -345, -360, null] },
];

export const DAYS = [840, 610, 455, 330, 260, 190, 345].map((value, i) => ({
  name: i < 6 ? `${i + 1}` : "7 or more",
  value,
}));

export const SOURCES: ComponentProps<typeof Bars>["rows"] = [
  {
    name: "google",
    icon: "logos/google",
    values: [1210, 402],
    numbers: ["1,210", "402", "33%"],
  },
  {
    name: "newsletter",
    icon: "mail",
    values: [640, 310],
    numbers: ["640", "310", "48%"],
  },
  {
    name: "direct or unknown",
    icon: "nothing",
    values: [420, 96],
    numbers: ["420", "96", "23%"],
  },
];

export const STEPS: FlowStep[] = [
  { name: "Signed up", users: 5148, lost: 0 },
  { name: "Created project", users: 4032, lost: 1116 },
  { name: "Invited teammate", users: 1511, lost: 2521 },
  { name: "Upgraded plan", users: 919, lost: 592 },
];

/** Who these people are, then who a part of them are. */
export const BY_PLAN: ThreadPart[] = [
  { id: "team", name: "Team", rest: "Not Team", value: 2310 },
  { id: "free", name: "Free", rest: "Not Free", value: 1984 },
  { id: "trial", name: "Trial", rest: "Not Trial", value: 612 },
  { id: "education", name: "Education", rest: "Not Education", value: 242 },
];
export const nextOf = (people: number): ThreadPart[] => [
  { id: "project", name: "Created project", value: 0.31 * people },
  { id: "pricing", name: "Viewed pricing", value: 0.12 * people },
  { id: "stopped", name: "Stopped there", value: 0.62 * people, hot: true },
];

export const MONTHS: HillPoint[] = [
  ["June", 402],
  ["July", 560],
  ["August", 590],
  ["September", 811],
  ["October", 1240],
  ["November", 996],
].map(([name, value]) => ({
  id: String(name),
  name: String(name),
  short: String(name).slice(0, 3),
  value: Number(value),
}));

export const COHORTS: Cohort[] = [
  { label: "Oct 19", size: 402, shares: [0.32, 0.27, 0.24, 0.22] },
  { label: "Oct 26", size: 398, shares: [0.31, 0.28, 0.25, null] },
  { label: "Nov 2", size: 415, shares: [0.44, 0.39, null, null] },
  { label: "Nov 9", size: 421, shares: [0.46, null, null, null] },
];

export const WAYS = [
  { steps: ["Signed up", "Created project", "Invited teammate"], people: 1204 },
  { steps: ["Signed up", "Created project", "Left"], people: 862 },
  { steps: ["Signed up", "Viewed pricing", "Left"], people: 310 },
];

export const TREE: WayNode = {
  name: "Signed up",
  count: 5148,
  next: [
    {
      name: "Added task",
      count: 4032,
      next: [
        { name: "Completed task", count: 1940, next: [] },
        { name: "Left comment", count: 1511, next: [] },
      ],
    },
    { name: "Viewed pricing", count: 640, next: [] },
  ],
};
