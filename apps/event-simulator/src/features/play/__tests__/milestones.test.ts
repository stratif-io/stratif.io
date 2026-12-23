import { describe, expect, it } from "vitest";
import { scenarioOf, settingsFor, STORIES } from "@/features/shared/scenario";
import { expectAudience } from "@/model/audience";
import { countPeople, drawPeople } from "@/model/people";
import { readLives } from "@/model/personas";
import { layOutCircuit, readCircuit, stageOf } from "../milestones";
import { lightOf, type Light } from "../lights";
import { columnOf, lookAt, type View } from "../today";

const story = STORIES.find(({ id }) => id === "pokemon_go")!;
const scenario = scenarioOf(story);
const settings = settingsFor({ story, people: 3000 }, scenario);
const people = drawPeople(
  settings,
  expectAudience(settings, scenario.days - 1),
  1,
);
const lives = readLives(people);
const counted = countPeople(people);
const DAY = 60;

const lit = (light: Light, view: View) => {
  const today = lookAt(people, DAY, view, scenario);
  let sum = 0;
  for (let i = 0; i < people.size; i++) {
    const column = columnOf(people, i, DAY, view);
    if (lightOf(light, { people, lives, today, whales: null }, i, column) === 1)
      sum++;
  }
  return sum;
};

it("crosses a milestone after enough active days", () => {
  expect([1, 2, 6, 7, 29, 30, 99, 100, 500].map(stageOf)).toEqual([
    0, 1, 1, 2, 2, 3, 3, 4, 4,
  ]);
});

describe("what a formula counts is what it lights", () => {
  it.each<[Light, number]>([
    ["joined", counted.byDate[DAY].joined],
    ["daily", counted.byDate[DAY].daily],
    ["monthly", counted.byDate[DAY].monthly],
  ])("%s, by date", (light, count) => {
    expect(lit(light, "date")).toBe(count);
  });

  const { before, here, active } = counted.byAge[DAY];
  it.each<[Light, number]>([
    ["churn", before - here],
    ["survival", here],
    ["retention", active],
  ])("%s, by age", (light, count) => {
    expect(lit(light, "age")).toBe(count);
  });
});

describe("the circuit", () => {
  const circuit = readCircuit(people, lives, null, DAY, "date");

  it("shows DAU in its band, and MAU above its line", () => {
    const { road, line, placeOf } = layOutCircuit(976, people.size, circuit);
    let onRoad = 0;
    let above = 0;
    circuit.stages.forEach((stage, i) => {
      if (stage < 0) return;
      const { y } = placeOf(i);
      if (y > road.top && y < road.bottom) onRoad++;
      if (y < line) above++;
    });
    expect(onRoad).toBe(counted.byDate[DAY].daily);
    expect(above).toBe(counted.byDate[DAY].monthly);
  });

  it("loses people somewhere, and everyone is someone", () => {
    const { reached, lost, personas } = circuit;
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    expect([...reached].sort((a, b) => b - a)).toEqual(reached);
    expect(sum(lost)).toBe(reached[0] - counted.byDate[DAY].monthly);
    expect(sum(Object.values(personas))).toBe(reached[0]);
  });
});
