import { MONTH } from "@/model/audience";
import type { People } from "@/model/people";
import {
  PERSONAS,
  personaOf,
  type Lives,
  type Persona,
  type Whales,
} from "@/model/personas";
import { luckOf } from "./stops";
import { columnOf, type View } from "./today";

/** Milestones, by number of active days. */
export const MILESTONES = [
  { days: 1, name: "Arrive" },
  { days: 2, name: "Return" },
  { days: 7, name: "Habit" },
  { days: 30, name: "Loyal" },
  { days: 100, name: "Core" },
];

/** The last milestone that so many active days have crossed. */
export const stageOf = (active: number) =>
  MILESTONES.reduce((last, { days }, i) => (active >= days ? i : last), 0);

/** Where everyone is on the day on screen, and who they have become. */
export function readCircuit(
  people: People,
  lives: Lives,
  whales: Whales | null,
  day: number,
  view: View,
) {
  const { size, days, joined } = people;
  /** -1 for those who have not come yet, or whose day is not known. */
  const stages = new Int8Array(size).fill(-1);
  const active = new Uint16Array(size);
  const since = new Uint8Array(size);
  const kinds = new Array<Persona | null>(size).fill(null);
  const reached = MILESTONES.map(() => 0);
  const lost = MILESTONES.map(() => 0);
  const personas = Object.fromEntries(
    PERSONAS.map((persona) => [persona, 0]),
  ) as Record<Persona, number>;
  for (let i = 0; i < size; i++) {
    const column = columnOf(people, i, day, view);
    if (column < joined[i]) continue;
    const cell = i * days + column;
    active[i] = lives.active[cell];
    since[i] = lives.since[cell];
    stages[i] = stageOf(active[i]);
    for (let stage = 0; stage <= stages[i]; stage++) reached[stage]++;
    if (since[i] >= MONTH) lost[stages[i]]++;
    const kind = personaOf(people, lives, whales?.from ?? null, i, column);
    kinds[i] = kind;
    personas[kind]++;
  }
  return { stages, active, since, kinds, reached, lost, personas };
}
export type Circuit = ReturnType<typeof readCircuit>;

export const HEIGHT = 360;
const ROAD = { top: 50, bottom: 118 };
const LINE = 236;
/** The pile starts under the count of those who are lost. */
const PILE = { top: LINE + 24, bottom: HEIGHT - 4 };

/** Further to the right: more active days. Lower: longer without coming. */
export function layOutCircuit(width: number, size: number, circuit: Circuit) {
  const { stages, active, since, lost } = circuit;
  const gutter = width < 600 ? 44 : 64;
  const stageWidth = (width - gutter) / MILESTONES.length;
  const usual = size <= 30 ? 13 : size <= 300 ? 8 : size <= 2000 ? 4.2 : 2.2;
  const radius = width < 600 ? Math.max(1.8, usual * 0.65) : usual;
  const startOf = (stage: number) => gutter + stage * stageWidth;

  const cell = Math.min(
    2 * radius + 1,
    Math.sqrt(
      ((stageWidth - 16) * (PILE.bottom - PILE.top)) / Math.max(1, ...lost),
    ) * 0.93,
  );
  const perRow = Math.max(1, Math.floor((stageWidth - 16) / cell));
  const piled = MILESTONES.map(() => 0);
  const slots = new Uint32Array(stages.length);
  stages.forEach((stage, i) => {
    if (stage >= 0 && since[i] >= MONTH) slots[i] = piled[stage]++;
  });

  return {
    road: ROAD,
    line: LINE,
    gutter,
    stageWidth,
    startOf,
    placeOf(i: number) {
      const stage = stages[i];
      const start = startOf(stage);
      if (since[i] >= MONTH) {
        return {
          x: start + 8 + cell * ((slots[i] % perRow) + 0.5),
          y: PILE.bottom - cell * (Math.floor(slots[i] / perRow) + 0.5),
          radius: Math.min(radius, cell / 2 - 0.2),
        };
      }
      const from = MILESTONES[stage].days;
      const to = MILESTONES[stage + 1]?.days ?? 4 * from;
      const done = Math.min(1, (active[i] - from + luckOf(i)) / (to - from));
      const edge = radius + 2;
      const [top, bottom] =
        since[i] === 0
          ? [ROAD.top + edge, ROAD.bottom - edge]
          : [ROAD.bottom + edge, LINE - edge];
      const low =
        since[i] === 0
          ? luckOf(i + 0.4)
          : (since[i] - 1 + luckOf(i + 0.4)) / (MONTH - 1);
      return {
        x: start + edge + done * (stageWidth - 2 * edge),
        y: top + low * (bottom - top),
        radius,
      };
    },
  };
}
