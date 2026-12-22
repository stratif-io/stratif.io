import type { AudienceSettings } from "@/model/audience";
import type { JourneyStep } from "@/model/journey";
import type { Moment } from "@/model/moments";
import stories from "../../../../../services/event_simulator/stories.json";
import { CONCEPTS, type Concept } from "./concepts";
import { EFFECTS } from "./effects";
import { DAYS } from "./useDays";

/** Who comes, when, and what they do. Every page looks at a part of it. */
export interface Scenario extends AudienceSettings {
  /** Sessions of an active day, on average. */
  sessions: number;
  journey: JourneyStep[];
}

/** Told by `services/event_simulator/stories.json`, for the seeder too. */
export type Story = (typeof stories)[number];
export const STORIES: Story[] = stories;

export interface Told {
  story: Story;
  scenario: Scenario;
}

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
    within(day, 0, DAYS) &&
    within(days, 1, DAYS + 1) &&
    within(strength, 0, EFFECTS[effect].max);
  return valid ? { effect, day, days, strength } : null;
}

/** `AddToCart:0.5:0.2`, or null when it is not a step. */
function readStep([event, ...numbers]: string[]): JourneyStep | null {
  const [next, again] = numbers.map(Number);
  const valid =
    /^[A-Za-z][A-Za-z0-9_]*$/.test(event) &&
    numbers.length === 2 &&
    within(next, 0, 1) &&
    within(again, 0, 0.95);
  return valid ? { event, next, again } : null;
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
  return {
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
  return {
    story,
    scenario: { ...scenarioOf(story), ...Object.fromEntries(said) },
  };
}

const writeSettings = (scenario: Scenario) => ({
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
    .map(({ event, next, again }) => [event, next, again].join(":"))
    .join(","),
});

/** What differs from the story: `leave=0.2&moments=`. */
export function writeChanges({ story, scenario }: Told): string {
  const usual = Object.values(writeSettings(scenarioOf(story)));
  return Object.entries(writeSettings(scenario))
    .filter(([, value], i) => value !== usual[i])
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
}

/** Numbers, names and `:,` only: nothing here needs to be escaped. */
export function writeLink(told: Told): string {
  const changes = writeChanges(told);
  return `?story=${told.story.id}${changes && `&${changes}`}`;
}
