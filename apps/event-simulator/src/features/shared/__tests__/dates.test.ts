import { expect, it } from "vitest";
import { ageTicks, dateTicks, nameDay, namePeriod } from "../dates";

const START = "2011-01-03";
const names = (ticks: { name: string }[]) => ticks.map(({ name }) => name);

it("names a day by its date, or by its number when there is none", () => {
  expect(nameDay(START, 190)).toBe("Jul 12, 2011");
  expect(nameDay(null, 190)).toBe("Day 190");
});

it("names the months of a story", () => {
  expect(namePeriod(START, 728)).toBe("Jan 2011 to Dec 2012");
  expect(namePeriod(null, 364)).toBe("364 days");
});

it("spaces the dates as the story is long", () => {
  expect(names(dateTicks(START, 0, 728))).toEqual([
    "Jul 2011",
    "Jan 2012",
    "Jul 2012",
  ]);
  expect(names(dateTicks(START, 0, 30))).toEqual([
    "Jan 3, 2011",
    "Jan 17, 2011",
  ]);
});

it("counts the days since people came", () => {
  expect(names(ageTicks(364))).toEqual(["D7", "D30", "D90", "D180", "D270"]);
});

it("leaves room between the days of a long story", () => {
  expect(names(dateTicks(null, 0, 364))).toEqual([
    "Day 30",
    "Day 90",
    "Day 180",
    "Day 270",
  ]);
});
