import { useMemo, useState } from "react";
import { Shuffle } from "lucide-react";
import { Button, Segmented, Slider } from "@stratif-io/design-system";
import { useTheme } from "@/hooks/useTheme";
import { expectAudience, type Expected } from "@/model/audience";
import type { JourneyStep } from "@/model/journey";
import { activityOn } from "@/model/moments";
import { countPeople, drawPeople, type People } from "@/model/people";
import { ConceptSliders } from "@/features/shared/ConceptSliders";
import { ageTicks, dateTicks, nameDay } from "@/features/shared/dates";
import {
  people as inPeople,
  roundUp,
  shortPeople,
  wholePercent,
} from "@/features/shared/format";
import { PageShell } from "@/features/shared/PageShell";
import { CROWDS, settingsFor } from "@/features/shared/scenario";
import { SeedCommand } from "@/features/shared/SeedCommand";
import { StoryBar } from "@/features/shared/StoryBar";
import { useScenario } from "@/features/shared/useScenario";
import { COUNTED, HOME, ON } from "./colors";
import { Follow } from "./Follow";
import { AgeFormulas, DateFormulas, SessionFormulas } from "./Formulas";
import { JourneySliders } from "./JourneySliders";
import { Lives } from "./Lives";
import { Moments } from "./Moments";
import { Plot, type Line } from "./Plot";
import { Scene } from "./Scene";
import { lookAt, type View } from "./today";
import { usePlayer } from "./usePlayer";
import { WhatToFix } from "./WhatToFix";

const CONCEPTS = [
  "leaveFirstDay",
  "difference",
  "activity",
  "invites",
  "weekend",
  "sessions",
] as const;

// In most stories, their first person comes early, stays a while, and leaves.
const FIRST_CROWD = 837;

const VIEWS = [
  { value: "date", label: "By date" },
  { value: "age", label: "From their first day" },
];

/** Beyond the age that one in ten has reached, there is mostly chance. */
const ENOUGH = 0.1;

/** From the first arrival, as long as there is something to see. */
function stretch({ size, joined, gone, days }: People, view: View) {
  const lived = Math.min(days - 1, gone[0]) - joined[0];
  if (view === "date") {
    const first = Math.min(...joined);
    return { first, last: size === 1 ? first + lived : days - 1 };
  }
  if (size === 1) return { first: 0, last: lived };
  const known = joined.map((day) => days - 1 - day).sort();
  return { first: 0, last: known[Math.floor(size * (1 - ENOUGH))] };
}

const total = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0);
const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : 0);

export function PlayPage() {
  const theme = useTheme();
  const state = useScenario();
  const { story, scenario, people: asked, before, move, bring } = state;
  const { days, journey } = scenario;
  const [seed, setSeed] = useState(FIRST_CROWD);
  const [view, setView] = useState<View>("date");

  const settings = useMemo(
    () => settingsFor({ story, people: asked }, scenario),
    [story, asked, scenario],
  );
  const now = useMemo(
    () => expectAudience(settings, days - 1),
    [settings, days],
  );
  const then = useMemo(
    () =>
      before &&
      expectAudience(
        settingsFor({ story, people: asked }, before),
        before.days - 1,
      ),
    [before, story, asked],
  );
  const people = useMemo(
    () => drawPeople(settings, now, seed),
    [settings, now, seed],
  );
  const counted = useMemo(() => countPeople(people), [people]);

  const { first, last } = stretch(people, view);
  const player = usePlayer({
    days,
    first,
    last,
    isBusy: (d) =>
      (view === "date" ? counted.byDate[d].daily : counted.byAge[d].active) > 0,
  });
  const { day } = player;
  // A single life would be a speck in a story of two years.
  const alone = asked === 1;
  const length =
    alone || view === "age"
      ? Math.max(30, last - first + (alone ? 3 : 1))
      : days;
  const from = alone ? Math.max(0, Math.min(first, days - length)) : 0;
  const today = useMemo(
    () => lookAt(people, day, view, scenario),
    [people, day, view, scenario],
  );

  /** Everyone from the start again, when they are not the same any more. */
  const restart = (size: number, from: number, next: View) => {
    const settings = settingsFor({ story, people: size }, scenario);
    const crowd = drawPeople(
      settings,
      expectAudience(settings, days - 1),
      from,
    );
    const { first, last } = stretch(crowd, next);
    player.replay(first, last);
  };

  const byDate = view === "date";
  const lines = byDate ? dateLines(now, then) : ageLines(now, then);
  const plotted: Line[] = [
    {
      ...lines[0],
      counted: byDate
        ? counted.byDate.map((d) => d.monthly)
        : counted.byAge.map((a) => ratio(a.here, a.known)),
    },
    {
      ...lines[1],
      counted: byDate
        ? counted.byDate.map((d) => d.daily)
        : counted.byAge.map((a) => ratio(a.active, a.known)),
    },
  ];
  const highest = Math.max(
    ...plotted[0].expected,
    ...plotted[0].counted,
    ...(plotted[0].before ?? []),
  );
  const activeOn = (expected: Expected) =>
    byDate ? expected.daily[day] : expected.byAge[day].active;
  const age = now.byAge[day];
  const dayChances = byDate
    ? { comes: activityOn(settings, day), leaves: now.leaving[day] }
    : {
        comes: ratio(age.active, age.here),
        leaves: 1 - ratio(age.here, age.before),
      };
  const formulas = { day, now, then, people: counted, settings };

  const adjust = (i: number, what: keyof JourneyStep, changed: JourneyStep) =>
    move(`${i} ${what}`, {
      journey: journey.map((step, j) => (i === j ? changed : step)),
    });

  return (
    <PageShell title={story.name} theme={theme}>
      <h1 className="sr-only">{story.name}</h1>
      <StoryBar {...state} />

      <div className="mt-3 grid items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <section aria-label="People" className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button size="sm" className="w-16" onClick={player.toggle}>
              {player.playing ? "Pause" : "Play"}
            </Button>
            <Segmented
              options={CROWDS.map((size) => ({
                value: String(size),
                label: inPeople(size),
              }))}
              value={String(asked)}
              onChange={(value) => {
                bring(Number(value));
                restart(Number(value), seed, view);
              }}
            />
            <span className="text-sm">
              {alone ? "person" : "people"}
              {people.weight > 1 && (
                <span className="text-muted-foreground">
                  , one dot for {people.weight.toFixed(1)}
                </span>
              )}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSeed(seed + 1);
                restart(asked, seed + 1, view);
              }}
            >
              <Shuffle size={14} className="mr-1.5" />
              {alone ? "Someone else" : "Other people"}
            </Button>
            <span className="ml-auto text-sm font-semibold tabular-nums">
              {byDate
                ? nameDay(story.start, day)
                : `${day} days after they came`}
            </span>
          </div>

          <Scene
            people={people}
            today={today}
            day={day}
            view={view}
            journey={journey}
            daily={dayChances}
            clock={player.clock}
            playing={player.playing}
          />
          <p className="text-xs text-muted-foreground">
            A Markov chain: the next arrow only depends on where they are. One
            exception, the exit: the longer people have stayed, the less they
            leave.
          </p>
          <Follow
            people={people}
            scenario={scenario}
            start={story.start}
            day={day}
            view={view}
            clock={player.clock}
            playing={player.playing}
          />

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2 text-sm">
            <h2 className="font-medium">
              {alone ? "Their life" : "Their lives"}
            </h2>
            <Segmented
              options={VIEWS}
              value={view}
              onChange={(value) => {
                setView(value as View);
                const { last } = stretch(people, value as View);
                player.choose(last);
              }}
            />
            <p className="min-w-0 flex-1 basis-64 text-muted-foreground">
              {byDate
                ? "One line per person. Add up a column: DAU."
                : "The same lines, all moved to one start. Add up a column: retention."}
            </p>
          </div>
          <Plot
            from={from}
            days={length}
            day={day}
            ticks={
              byDate ? dateTicks(story.start, from, length) : ageTicks(length)
            }
            moments={byDate ? scenario.moments : []}
            lines={
              alone
                ? plotted.map((line) => ({ ...line, counted: [] }))
                : plotted
            }
            max={byDate ? roundUp(highest) : 1}
            format={byDate ? shortPeople : wholePercent}
            onDayChange={player.choose}
          >
            <Lives
              people={people}
              from={from}
              length={length}
              day={day}
              view={view}
            />
          </Plot>
          <Slider
            value={[day]}
            min={from}
            max={from + length - 1}
            step={1}
            onValueChange={([d]) => player.choose(d)}
            thumbProps={{
              "aria-label": "Day",
              "aria-valuetext": byDate ? nameDay(story.start, day) : `D${day}`,
            }}
            className="ml-10 w-auto py-1"
          />
          <Legend lines={plotted} alone={alone} />
        </section>

        <section aria-label="Maths" className="min-w-0 tabular-nums">
          <p className="mb-2 rounded-md bg-muted px-3 py-2 text-sm">
            {byDate ? story.look.audience : story.look.retention}
          </p>
          {byDate ? (
            <DateFormulas {...formulas} />
          ) : (
            <AgeFormulas {...formulas} />
          )}
          <SessionFormulas
            scenario={scenario}
            before={before}
            daily={activeOn(now)}
            dailyBefore={then ? activeOn(then) : undefined}
            today={today}
            weight={people.weight}
          />
        </section>
      </div>

      <section aria-label="Settings" className="mt-4 space-y-4 border-t pt-4">
        <ConceptSliders concepts={CONCEPTS} settings={scenario} onMove={move} />
        <Moments
          moments={scenario.moments}
          day={byDate ? day : 0}
          days={days}
          start={story.start}
          onChange={(moments) => move("moments", { moments })}
        />
        <div className="grid gap-x-8 gap-y-4 border-t pt-3 lg:grid-cols-[minmax(0,1fr)_25rem]">
          <div>
            <h2 className="text-sm font-medium">What they do in a session</h2>
            <p className="mb-2 text-sm text-muted-foreground">
              {story.look.session}
            </p>
            <JourneySliders journey={journey} onAdjust={adjust} />
          </div>
          <WhatToFix scenario={scenario} daily={activeOn(now)} />
        </div>
      </section>
      <SeedCommand {...state} expected={total(now.joined)} />
    </PageShell>
  );
}

const dateLines = (now: Expected, then: Expected | null) => [
  { name: "MAU", color: HOME, expected: now.monthly, before: then?.monthly },
  { name: "DAU", color: ON, expected: now.daily, before: then?.daily },
];

function ageLines(now: Expected, then: Expected | null) {
  const survival = ({ byAge }: Expected) =>
    byAge.map(({ here, known }) => ratio(here, known));
  const retention = ({ byAge }: Expected) =>
    byAge.map(({ active, known }) => ratio(active, known));
  return [
    {
      name: "Survival",
      color: HOME,
      expected: survival(now),
      before: then ? survival(then) : undefined,
    },
    {
      name: "Retention",
      color: ON,
      expected: retention(now),
      before: then ? retention(then) : undefined,
    },
  ];
}

interface LegendProps {
  lines: Line[];
  alone: boolean;
}

const Legend = ({ lines, alone }: LegendProps) => (
  <div className="ml-10 text-xs text-muted-foreground">
    <ul className="flex flex-wrap gap-x-4">
      {[
        ...lines.map(({ name, color }) => ({
          name: `${name}, formula`,
          color,
        })),
        ...(alone
          ? []
          : [{ name: "Counted among these people", color: COUNTED }]),
        ...(lines[0].before
          ? [{ name: "Before", color: "hsl(var(--muted-foreground))" }]
          : []),
      ].map(({ name, color }) => (
        <li key={name} className="flex items-center gap-1.5">
          <span className="h-0.5 w-4" style={{ background: color }} />
          {name}
        </li>
      ))}
    </ul>
    {alone && (
      <p className="mt-1">
        One person comes or does not: the formula only gives their chances.
        Bring more people, and it starts to tell the truth.
      </p>
    )}
  </div>
);
