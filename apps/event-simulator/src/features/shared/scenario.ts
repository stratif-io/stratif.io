import { newUsers, type AudienceSettings } from "@/model/audience";
import type { JourneyStep } from "@/model/journey";
import type { Moment } from "@/model/moments";
import stories from "../../../../../services/event_simulator/stories.json";
import hours from "../../../../../services/event_simulator/hours.json";
import { CONCEPTS, type Concept } from "./concepts";
import { EFFECTS } from "./effects";

/** Who comes, when, and what they do. */
export interface Scenario extends Omit<AudienceSettings, "arrivals"> {
  /** How long the story lasts. */
  days: number;
  /** Sessions of an active day, on average. */
  sessions: number;
  /** How much people differ in their chance to reach the last step. */
  whales: number;
  journey: JourneyStep[];
}

/** Told by `services/event_simulator/stories.json`, for the seeder too. */
export type Story = (typeof stories)[number];
export const STORIES: Story[] = stories;

/** How many people come at each hour of a day. Stories start on a Monday. */
export const hoursOf = ({ hours: name }: Story, day: number): number[] =>
  hours[name as keyof typeof hours][day % 7 >= 5 ? "weekend" : "weekday"];

export const CROWDS = [1, 10, 100, 1000, 10_000];

export interface Told {
  story: Story;
  scenario: Scenario;
  /** How many people the story brings, before anything is changed in it. */
  people: number;
}

const LONGEST = 3650;
const CONCEPT_NAMES = Object.keys(CONCEPTS) as Concept[];

const within = (value: number, min: number, max: number) =>
  value >= min && value <= max;

const rows = (text: string) =>
  text ? text.split(",").map((row) => row.split(":")) : [];

/** `arrivals:75:5:3`, or null when it is not a moment. */
function readMoment([name, ...numbers]: string[]): Moment | null {
  const effect = Object.keys(EFFECTS).find((known) => known === name) as
    Moment["effect"] | undefined;
  const [day, days, strength] = numbers.map(Number);
  const valid =
    effect &&
    numbers.length === 3 &&
    Number.isInteger(day) &&
    Number.isInteger(days) &&
    within(day, 0, LONGEST) &&
    within(days, 1, LONGEST) &&
    within(strength, 0, EFFECTS[effect].max);
  return valid ? { effect, day, days, strength } : null;
}

/** `AddToCart:0.5:0.2` or `GameOver:0.1:0:0.8`, or null when it is not a step. */
function readStep([event, ...numbers]: string[]): JourneyStep | null {
  const [next, again, back = 0] = numbers.map(Number);
  const valid =
    /^[A-Za-z][A-Za-z0-9_]*$/.test(event) &&
    (numbers.length === 2 || numbers.length === 3) &&
    within(next, 0, 1) &&
    within(again, 0, 0.95) &&
    within(back, 0, 0.95) &&
    next + back <= 1 + 1e-9;
  return valid ? { event, next, again, back } : null;
}

/** All of them, or null when one cannot be read. */
function readRows<T>(
  text: string | null,
  read: (row: string[]) => T | null,
): T[] | null {
  if (text === null) return null;
  const values = rows(text).map(read);
  return values.includes(null) ? null : (values as T[]);
}

/** What a link says. The rest is null. */
function readSettings(link: URLSearchParams) {
  const concept = (name: Concept) => {
    const { inLink, min, max } = CONCEPTS[name];
    const value = parseFloat(link.get(inLink) ?? "");
    return within(value, min, max) ? value : null;
  };
  const journey = readRows(link.get("journey"), readStep);
  const days = Number(link.get("days"));
  return {
    days: Number.isInteger(days) && within(days, 7, LONGEST) ? days : null,
    ...(Object.fromEntries(
      CONCEPT_NAMES.map((name) => [name, concept(name)]),
    ) as Record<Concept, number | null>),
    moments: readRows(link.get("moments"), readMoment),
    journey: journey?.length ? journey : null,
  };
}

export const scenarioOf = (story: Story) =>
  readSettings(new URLSearchParams(story.settings)) as Scenario;

export function readLink(search: string): Told {
  const link = new URLSearchParams(search);
  const story =
    STORIES.find(({ id }) => id === link.get("story")) ?? STORIES[0];
  const said = Object.entries(readSettings(link)).filter(
    ([, value]) => value !== null,
  );
  const people = Number(link.get("people"));
  return {
    story,
    people: CROWDS.includes(people) ? people : CROWDS[0],
    scenario: { ...scenarioOf(story), ...Object.fromEntries(said) },
  };
}

const writeSettings = (scenario: Scenario) => ({
  days: String(scenario.days),
  ...Object.fromEntries(
    CONCEPT_NAMES.map((name) => [
      CONCEPTS[name].inLink,
      String(scenario[name]),
    ]),
  ),
  moments: scenario.moments
    .map(({ effect, day, days, strength }) =>
      [effect, day, days, strength].join(":"),
    )
    .join(","),
  journey: scenario.journey
    .map(({ event, next, again, back }) =>
      [event, next, again, ...(back > 0 ? [back] : [])].join(":"),
    )
    .join(","),
});

/** What differs from the story: `leave=0.2&moments=`. */
export function writeChanges({
  story,
  scenario,
}: Omit<Told, "people">): string {
  const usual = Object.values(writeSettings(scenarioOf(story)));
  return Object.entries(writeSettings(scenario))
    .filter(([, value], i) => value !== usual[i])
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
}

/** Numbers, names and `:,` only: nothing here needs to be escaped. */
export function writeLink(told: Told): string {
  const changes = writeChanges(told);
  return `?story=${told.story.id}&people=${told.people}${changes && `&${changes}`}`;
}

/** With the arrivals that bring so many people in the story as it is told. */
export function settingsFor(
  { story, people }: Pick<Told, "story" | "people">,
  scenario: Scenario,
): AudienceSettings {
  const usual = scenarioOf(story);
  const each = newUsers({ ...usual, arrivals: 1 }, usual.days - 1);
  const total = each.reduce((sum, users) => sum + users, 0);
  return { ...scenario, arrivals: people / total };
}
