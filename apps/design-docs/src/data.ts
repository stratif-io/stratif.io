/** One small story, told by every figure of the catalogue. */
import type { ComponentProps } from "react";
import { colourAt, colourOf } from "@stratif-io/design-system";
import type {
  Bars,
  BeadsPack,
  Clock,
  Cohort,
  Crowd,
  CrowdPerson,
  FlowStep,
  HillPoint,
  RingFlowProps,
  ThreadPart,
  Told,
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

/** People at each hour: awake from 7 to 22, with a rush when they come home. */
const awake = [
  4, 2, 1, 1, 2, 6, 16, 34, 52, 60, 64, 66, 70, 62, 56, 58, 68, 86, 94, 84, 66,
  46, 26, 12,
];
const WEEK: [name: string, size: number, later: number][] = [
  ["All week", 1, 0],
  ["Monday", 1.05, 0],
  ["Tuesday", 1.1, 0],
  ["Wednesday", 1.1, 0],
  ["Thursday", 1.15, 0],
  ["Friday", 1.2, 1],
  ["Saturday", 0.8, 3],
  ["Sunday", 0.6, 3],
];
export const HOURS: ComponentProps<typeof Clock>["days"] = WEEK.map(
  ([name, size, later]) => ({
    name,
    values: awake.map((_, hour) => size * awake[(hour + 24 - later) % 24]),
  }),
);

/** What people did: a single thing, more of them, or something again on another day. */
export const DID = [
  "did a single thing",
  "did more on one day",
  "came back on another day",
];

/** The same people, put together in three ways. */
export const ENGAGEMENT: Record<string, BeadsPack[]> = {
  Everybody: DID.map((name, i) => ({
    name,
    counts: [1050, 720, 230].map((count, kind) => (kind === i ? count : 0)),
    onSelect: () => {},
  })),
  Source: [
    ["google", "logos/google", 520, 300, 60],
    ["newsletter", "mail", 130, 240, 130],
    ["no source", "nothing", 240, 70, 10],
    ["github", "logos/github", 160, 110, 30],
  ].map(packOf),
  Country: [
    ["France", "flags/fr", 480, 330, 110],
    ["Germany", "flags/de", 240, 160, 50],
    ["Spain", "flags/es", 130, 90, 30],
    ["Italy", "flags/it", 90, 70, 20],
    ["Belgium", "flags/be", 60, 40, 10],
    ["Austria", "flags/at", 30, 10, 10],
    ["Portugal", "flags/pt", 20, 20, 0],
  ].map(packOf),
};

function packOf([name, icon, ...counts]: (string | number)[]): BeadsPack {
  return {
    name: String(name),
    icon: icon as BeadsPack["icon"],
    counts: counts.map(Number),
    onSelect: () => {},
  };
}

/** A number that takes the people behind it. */
export const follow = (text: string): Told => ({ text, onSelect: () => {} });

export const SOURCES: ComponentProps<typeof Bars>["rows"] = [
  {
    name: "google",
    icon: "logos/google",
    values: [1210, 402],
    numbers: [follow("1,210"), follow("402"), "33%"],
  },
  {
    name: "newsletter",
    icon: "mail",
    values: [640, 310],
    numbers: [follow("640"), follow("310"), "48%"],
  },
  {
    name: "direct or unknown",
    icon: "nothing",
    values: [420, 96],
    numbers: [follow("420"), follow("96"), "23%"],
  },
];

export const STEPS: FlowStep[] = [
  { name: "Signed up", users: 5148, lost: 0 },
  { name: "Created project", users: 4032, lost: 1116 },
  { name: "Invited teammate", users: 1511, lost: 2521 },
  { name: "Upgraded plan", users: 919, lost: 592 },
];

/** The same steps, for each phone and each computer. A payment can be refused before it goes. */
export const PAYING: Pick<RingFlowProps, "steps" | "groups"> = {
  steps: [
    { name: "Added to cart" },
    { name: "Opened checkout" },
    { name: "Payment refused", optional: true },
    { name: "Paid" },
  ],
  groups: [
    ["iPhone", "apple", 338, 164, 98, 71, 14],
    ["Windows", "windows", 329, 222, 8, 205, 3],
    ["Android", "android", 247, 117, 6, 105, 2],
    ["Mac", "apple", 204, 133, 10, 116, 5],
    ["iPad", "apple", 59, 44, 5, 41, 1],
  ].map(([name, logo, ...users]) => ({
    name: String(name),
    fill: colourOf(`logos/${logo}`) ?? colourAt(-1),
    users: users.slice(0, 4).map(Number),
    onward: { 2: Number(users[4]) },
  })),
};

/** Who these people are, then who a part of them are. */
export const BY_PLAN: ThreadPart[] = [
  { id: "team", name: "Team", rest: "Not Team", value: 2310 },
  { id: "free", name: "Free", rest: "Not Free", value: 1984 },
  { id: "trial", name: "Trial", rest: "Not Trial", value: 612 },
  { id: "education", name: "Education", rest: "Not Education", value: 242 },
];
export const BY_DEVICE: ThreadPart[] = [
  { id: "desktop", name: "Desktop", rest: "Not on Desktop", value: 3191 },
  { id: "mobile", name: "Mobile", rest: "Not on Mobile", value: 1650 },
  { id: "tablet", name: "Tablet", rest: "Not on Tablet", value: 307 },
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

const LENGTH = 90; // days
/** Always the same number for the same seed, between 0 and 1. */
const luck = (seed: number) => {
  const far = Math.sin(seed * 78.233) * 43758.5453;
  return far - Math.floor(far);
};
/** Most of them come once, some come back for a while, and a few almost every day. */
const VISITORS = Array.from({ length: 320 }, (_, i): CrowdPerson => {
  const first = Math.floor(LENGTH * luck(i + 1));
  const kind = luck(i + 0.3);
  const every = kind < 0.5 ? LENGTH : kind < 0.85 ? 9 : kind < 0.96 ? 3 : 1.3;
  const until = first + (LENGTH - first) * luck(i + 0.6) ** 0.4;
  const days = [first];
  for (let day = first; day < until; day += every * (0.5 + luck(day + i)))
    days.push(Math.floor(day));
  return { id: `visitor ${i + 1}`, days: [...new Set(days)] };
});

export const CROWD: Pick<
  ComponentProps<typeof Crowd>,
  "people" | "stages" | "days"
> = {
  people: VISITORS,
  days: Array.from({ length: LENGTH }, (_, i) => {
    const day = new Date(2026, 8, 24 + i);
    return day.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }),
  stages: [
    { days: 1, name: "1 day", short: "1 day" },
    { days: 2, name: "2 to 6 days", short: "2 to 6" },
    { days: 7, name: "7 to 29 days", short: "7 to 29" },
    { days: 30, name: "30 days or more", short: "30+" },
  ].map((stage, i, all) => {
    const mine = VISITORS.filter(
      ({ days }) =>
        days.length >= stage.days &&
        days.length < (all[i + 1]?.days ?? Infinity),
    ).map(({ days }) => LENGTH - 1 - days[days.length - 1]);
    const here = mine.filter((away) => !away).length;
    const gone = mine.filter((away) => away >= 30).length;
    return { ...stage, total: { here, away: mine.length - here - gone, gone } };
  }),
};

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
