import { useCallback, useMemo, useState } from "react";
import { Shuffle } from "lucide-react";
import { Button, Segmented, Slider } from "@stratif-io/design-system";
import { useTheme } from "@/hooks/useTheme";
import { expectAudience, type Expected } from "@/model/audience";
import { activityOn } from "@/model/moments";
import { sessionsOn } from "@/model/journey";
import { ACTIVE, countPeople, drawPeople, type People } from "@/model/people";
import { findWhales, readLives, type Persona } from "@/model/personas";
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
import { Circuit } from "./Circuit";
import { readCircuit } from "./milestones";
import { COUNTED, HOME, ON } from "./colors";
import { Follow } from "./Follow";
import {
  AgeFormulas,
  DateFormulas,
  SessionFormulas,
  WhaleFormula,
} from "./Formulas";
import { Lighting, lightOf, LIGHTS, type Light } from "./lights";
import { Personas } from "./Personas";
import { Plot, type Line } from "./Plot";
import { Scene } from "./Scene";
import { Settings } from "./Settings";
import { columnOf, deepest, lookAt, type View } from "./today";
import { usePlayer } from "./usePlayer";

// In most stories, their first person comes early, stays a while, and leaves.
const FIRST_CROWD = 837;

const VIEWS = [
  { value: "date", label: "By date" },
  { value: "age", label: "From their first day" },
];

const SCENES = [
  { value: "life", label: "Their life" },
  { value: "session", label: "A session" },
];

/** The top few of ten people mean nothing, and ten thousand take too long. */
const canHaveWhales = (size: number) => size >= 50 && size <= 1500;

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
  const [scene, setScene] = useState("life");
  const [chosen, setChosen] = useState(0);
  const [pointed, setPointed] = useState<Light | null>(null);
  const [pinned, setPinned] = useState<Light | null>(null);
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

  const followed = chosen < people.size ? chosen : 0;
  const lives = useMemo(() => readLives(people), [people]);
  const whales = useMemo(() => {
    const { size, seeds, status } = people;
    if (!canHaveWhales(size)) return null;
    const reached = Array.from({ length: size }, (_, i) => {
      const on: number[] = [];
      for (let d = 0; d < days; d++) {
        if (status[i * days + d] !== ACTIVE) continue;
        for (const session of sessionsOn(scenario, seeds[i], d)) {
          if (deepest(session) === scenario.journey.length - 1) on.push(d);
        }
      }
      return on;
    });
    return findWhales(reached, days);
  }, [people, scenario, days]);
  const circuit = useMemo(
    () => readCircuit(people, lives, whales, day, view),
    [people, lives, whales, day, view],
  );

  const counts = useCallback(
    (light: Light, i: number) =>
      lightOf(
        light,
        { people, lives, today, whales },
        i,
        columnOf(people, i, day, view),
      ),
    [people, lives, today, whales, day, view],
  );
  const light = pointed ?? pinned;
  const brightness = (i: number) => (light ? counts(light, i) : 1);
  const lighting = {
    light,
    point: setPointed,
    pin: (light: Light) => setPinned(pinned === light ? null : light),
    countsThem: (light: Light) => counts(light, followed) === 1,
  };
  /** The next one of them, so that a second click shows someone else. */
  const followOne = (persona: Persona) => {
    const next = circuit.kinds.indexOf(persona, followed + 1);
    setChosen(next < 0 ? circuit.kinds.indexOf(persona) : next);
  };
  const lost = total(circuit.lost) * people.weight;

  /** Everyone from the start again, when they are not the same any more. */
  const restart = (size: number, from: number, next: View) => {
    const settings = settingsFor({ story, people: size }, scenario);
    const crowd = drawPeople(
      settings,
      expectAudience(settings, days - 1),
      from,
    );
    const { first, last } = stretch(crowd, next);
    setChosen(0);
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

  return (
    <Lighting.Provider value={lighting}>
      <PageShell title={story.name} theme={theme} wide>
        <h1 className="sr-only">{story.name}</h1>
        <StoryBar {...state} />

        <div className="mt-3 grid items-start gap-x-6 gap-y-5 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)_20rem] 2xl:grid-cols-[18rem_minmax(0,1fr)_23rem]">
          <section
            aria-label="People"
            className="min-w-0 space-y-2 lg:col-start-2 lg:row-start-1"
          >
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

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Segmented options={SCENES} value={scene} onChange={setScene} />
              <p
                role="status"
                aria-live={light ? "polite" : "off"}
                className="min-w-0 flex-1 basis-72 text-sm text-muted-foreground"
              >
                {light
                  ? `${LIGHTS[light].who}${scene === "life" ? ` ${LIGHTS[light].where}` : ""}`
                  : `${inPeople(lost)} not seen for 30 days: lost, as far as their data tells. In truth, ${inPeople(today.count.gone * people.weight)} left for good.`}
              </p>
            </div>
            {scene === "life" ? (
              <>
                <Circuit
                  people={people}
                  circuit={circuit}
                  view={view}
                  followed={followed}
                  brightness={brightness}
                  onFollow={setChosen}
                />
                <Personas
                  counts={circuit.personas}
                  weight={people.weight}
                  whaleRule={
                    whales &&
                    `${whales.least} ${journey[journey.length - 1].event} or more`
                  }
                  onFollow={followOne}
                />
              </>
            ) : (
              <Scene
                people={people}
                today={today}
                day={day}
                view={view}
                journey={journey}
                daily={dayChances}
                followed={followed}
                brightness={brightness}
                clock={player.clock}
                playing={player.playing}
              />
            )}
            <Follow
              people={people}
              scenario={scenario}
              story={story}
              followed={followed}
              persona={scene === "life" ? circuit.kinds[followed] : null}
              day={day}
              view={view}
              clock={player.clock}
              playing={player.playing}
            />

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2 text-sm">
              <h2 className="font-medium">Day after day</h2>
              <Segmented
                options={VIEWS}
                value={view}
                onChange={(value) => {
                  setView(value as View);
                  const { last } = stretch(people, value as View);
                  player.choose(last);
                }}
              />
              <p className="text-muted-foreground">
                {byDate
                  ? "The formulas, and what is counted among these people."
                  : "The same people, as if all had come on the same day."}
              </p>
              <Legend lines={plotted} alone={alone} />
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
            />
            <Slider
              value={[day]}
              min={from}
              max={from + length - 1}
              step={1}
              onValueChange={([d]) => player.choose(d)}
              thumbProps={{
                "aria-label": "Day",
                "aria-valuetext": byDate
                  ? nameDay(story.start, day)
                  : `D${day}`,
              }}
              className="ml-10 w-auto py-1"
            />
            {alone && (
              <p className="ml-10 text-xs text-muted-foreground">
                One person comes or does not: the formula only gives their
                chances. Bring more people, and it starts to tell the truth.
              </p>
            )}
          </section>

          <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-full">
            <Settings
              story={story}
              scenario={scenario}
              move={move}
              day={byDate ? day : 0}
            />
          </div>

          <section
            aria-label="Maths"
            className="min-w-0 tabular-nums lg:col-start-2 lg:max-xl:grid lg:max-xl:grid-cols-2 lg:max-xl:gap-x-6 xl:col-start-3 xl:row-start-1"
          >
            <p className="col-span-2 mb-2 rounded-md bg-muted px-3 py-2 text-sm">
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
            {byDate && whales && (
              <WhaleFormula
                scenario={scenario}
                share={whales.share[day]}
                whales={whales.from.filter((from) => from <= day).length}
                came={circuit.reached[0]}
              />
            )}
          </section>
        </div>

        <SeedCommand {...state} expected={total(now.joined)} />
      </PageShell>
    </Lighting.Provider>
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
  <ul className="ml-auto flex flex-wrap gap-x-4 text-xs text-muted-foreground">
    {[
      ...lines.map(({ name, color }) => ({ name: `${name}, formula`, color })),
      ...(alone ? [] : [{ name: "Counted", color: COUNTED }]),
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
);
