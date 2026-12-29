import { useState } from "react";
import {
  Bars,
  Beads,
  Button,
  Cohorts,
  Clock,
  Columns,
  Compare,
  Curves,
  Crowd,
  Flow,
  Hill,
  Layers,
  Life,
  MiniCohorts,
  MiniFlow,
  Ranks,
  RingFlow,
  Rings,
  Segmented,
  Thread,
  ThreadLine,
  Turn,
  WayTree,
  Ways,
  YearStrip,
  colourAt,
  count,
  heat,
  percent,
  tone,
  toneAt,
  type Direction,
  type Paint,
  type Tone,
} from "@stratif-io/design-system";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";
import { Painted } from "../components/Painted";
import {
  BY_DEVICE,
  BY_PLAN,
  COHORTS,
  CROWD,
  DATES,
  DAYS,
  DID,
  ENGAGEMENT,
  EVENTS,
  HOURS,
  LIFECYCLE,
  MONTHS,
  PAYING,
  PEOPLE,
  PEOPLE_BEFORE,
  PLANS,
  PLANS_BY_DAY,
  SOURCES,
  STEPS,
  TREE,
  WAYS,
  WEEKS,
  WEEKS_IN_FULL,
  nextOf,
} from "../data";

const TONES: Tone[] = [1, 2, 3, 4, 5, 6, 7, 8];
const VALUES = ["the first", "the second", "the third", "all the others"];
const SHARES = [0, 0.2, 0.4, 0.6, 0.8, 1];

const colourOf = (name: string) =>
  colourAt(EVENTS.findIndex((event) => event.name === name));

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Plans over time, and everything together. */
const ringsOf = (plans: typeof PLANS) => {
  const all = plans[0].values.map((_, i) =>
    sum(plans.map(({ values }) => values[i])),
  );
  return {
    whole: { name: "All events", values: all, total: sum(all) },
    rows: plans.map(({ name, values }, i) => ({
      id: name,
      name,
      values,
      total: sum(values),
      fill: colourAt(i),
    })),
    unit: "events",
    says: (value: number) => `${count(value)} events`,
  };
};

function Swatch({ paint, children }: { paint: Paint; children: string }) {
  return (
    <span
      className="grid h-14 flex-1 place-items-center text-sm font-medium first:rounded-l-lg last:rounded-r-lg"
      style={{ background: paint.fill, color: paint.ink }}
    >
      {children}
    </span>
  );
}

function YearStripDemo() {
  const [[from, to], setWindow] = useState([14, 34]);
  return (
    <YearStrip
      values={PEOPLE}
      days={7 * PEOPLE.length}
      from={from}
      to={to}
      marks={WEEKS.map((label, i) => ({ at: 7 * i, label }))}
      onChange={(first, last) => setWindow([first, last])}
      className="h-24 w-full max-w-lg"
    />
  );
}

function CrowdDemo() {
  const [taken, setTaken] = useState("Click a number, or a dot");
  return (
    <div className="w-full max-w-4xl">
      <Crowd
        {...CROWD}
        window={30}
        onSelect={({ stage, isGone, day }) =>
          setTaken(
            `${CROWD.stages[stage].name}${isGone ? ", gone" : ""}, on ${CROWD.days[day]}`,
          )
        }
        onOpen={setTaken}
      />
      <p className="mt-3 text-sm text-muted-foreground">{taken}</p>
    </div>
  );
}

function RingsDemo() {
  const [by, setBy] = useState("nothing");
  const rings = ringsOf(PLANS);
  return (
    <div className="grid w-full gap-4">
      <Segmented
        label="Split"
        options={[
          { value: "nothing", label: "All together" },
          { value: "plan", label: "By plan" },
        ]}
        value={by}
        onChange={setBy}
        className="justify-self-start"
      />
      <Rings
        {...rings}
        rows={by === "plan" ? rings.rows : []}
        labels={WEEKS_IN_FULL}
        ticks={WEEKS}
        per="week"
        onSelect={() => {}}
        onStretch={() => {}}
        className="h-[480px]"
      />
    </div>
  );
}

function RingFlowDemo() {
  const [chosen, setChosen] = useState<string>();
  const [direction, setDirection] = useState<Direction>();
  return (
    <RingFlow
      {...PAYING}
      chosen={chosen}
      onChoose={setChosen}
      direction={direction}
      onDirection={setDirection}
      onSelect={() => {}}
      className="w-full"
    />
  );
}

function ClockDemo() {
  const [day, setDay] = useState(0);
  return (
    <div className="h-[460px] w-full max-w-5xl max-desk:h-auto">
      <Clock
        days={HOURS}
        day={day}
        onDay={setDay}
        says={(value) => `${count(value)} people`}
        onSelect={() => {}}
      />
    </div>
  );
}

function BeadsDemo() {
  const [by, setBy] = useState("Everybody");
  return (
    <div className="grid w-full max-w-5xl gap-6">
      <Segmented
        label="Split"
        options={Object.keys(ENGAGEMENT).map((name) => ({
          value: name,
          label: name,
        }))}
        value={by}
        onChange={setBy}
        className="justify-self-start"
      />
      <Beads kinds={DID} packs={ENGAGEMENT[by]} />
    </div>
  );
}

function ZoomDemo() {
  const all = [0, DATES.length - 1];
  const [[first, last], setDays] = useState(all);
  const days = DATES.slice(first, last + 1);
  return (
    <div className="grid w-full gap-4">
      <div className="h-[260px]">
        <Compare
          name="Events per day"
          now={ringsOf(PLANS_BY_DAY).whole.values.slice(first, last + 1)}
          labels={days}
          ticks={days}
          format={count}
          onStretch={(from, to) => setDays([first + from, first + to])}
        />
      </div>
      <Button
        variant="secondary"
        size="sm"
        disabled={days.length === DATES.length}
        onClick={() => setDays(all)}
        className="justify-self-start"
      >
        All the days
      </Button>
    </div>
  );
}

const LOOKS = [
  {
    id: "plan",
    name: "Plan",
    finding: "45% had plan Team, more than any other plan",
    parts: BY_PLAN,
    said: ["had plan", "did not have plan"],
  },
  {
    id: "device",
    name: "Device",
    finding: "62% were on Desktop, more than on any other device",
    parts: BY_DEVICE,
    said: ["were on", "were not on"],
  },
];

function ThreadDemo() {
  const [look, setLook] = useState("plan");
  const [kept, setKept] = useState<string>();
  const [isRest, setRest] = useState(false);
  const { finding, parts, said } = LOOKS.find(({ id }) => id === look)!;
  const all = sum(parts.map(({ value }) => value));
  const part = parts.find(({ id }) => id === kept);
  const value = part && (isRest ? all - part.value : part.value);
  return (
    <Thread className="w-full">
      <ThreadLine
        value={all}
        said="people came"
        looks={LOOKS}
        look={look}
        onLook={setLook}
        finding={part ? "" : finding}
        parts={parts}
        kept={part && { id: part.id, value: value!, isRest }}
        onKeep={(id, isRest) => {
          setKept(id);
          setRest(isRest);
        }}
        onResume={() => setKept(undefined)}
      />
      {part && (
        <ThreadLine
          value={value!}
          said={`of them ${said[isRest ? 1 : 0]} ${part.name}`}
          looks={[{ id: "next", name: "Next step" }]}
          look="next"
          onLook={() => {}}
          finding="62% stopped there"
          parts={nextOf(value!)}
          onKeep={() => {}}
          onResume={() => {}}
        />
      )}
    </Thread>
  );
}

export function FiguresSection() {
  return (
    <ComponentSection
      id="figures"
      title="Figures"
      note="Teal is for the whole, and for its parts. A value among others has a colour of its own, and the warm one is for the one thing to look at. Names stand next to what they name."
    >
      <ComponentRow label="tone(rank), for the parts of a whole">
        <div className="flex w-full max-w-2xl">
          {TONES.map((name) => (
            <Swatch key={name} paint={tone(name)}>
              {String(name)}
            </Swatch>
          ))}
        </div>
      </ComponentRow>

      <ComponentRow label="colourAt(rank), for the values of a property. Texts keep their ink">
        <ul className="flex flex-wrap gap-x-8 gap-y-3 text-sm font-medium">
          {VALUES.map((name, i) => (
            <Painted key={name} colour={colourAt(i)}>
              {name}
            </Painted>
          ))}
        </ul>
      </ComponentRow>

      <ComponentRow label="heat(share), for how much">
        <div className="flex w-full max-w-2xl">
          {SHARES.map((share) => (
            <Swatch key={share} paint={heat(share)}>
              {`${100 * share}%`}
            </Swatch>
          ))}
        </div>
      </ComponentRow>

      <ComponentRow label="Rings, for how a whole is shared over time. The surface of a ring is its number">
        <div className="flex h-[520px] w-full">
          <Rings
            {...ringsOf(PLANS)}
            labels={WEEKS_IN_FULL}
            ticks={WEEKS}
            per="week"
            mark={{ at: 3, name: "Trial", text: "1,650" }}
            open={{ first: false, last: true, isNow: true }}
            className="flex-1"
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Rings, when there are too many of them: ribbons, as thick as their number">
        <div className="flex h-[480px] w-full">
          <Rings
            {...ringsOf(PLANS_BY_DAY)}
            labels={DATES}
            ticks={DATES}
            per="day"
            className="flex-1"
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Rings, with nothing to separate: the curve has all the room. The figure moves from one question to the next. A needle shows where a click takes the people behind">
        <RingsDemo />
      </ComponentRow>

      <ComponentRow label="Layers, with what is gone under the ground. A click takes the people of a layer in a week">
        <div className="h-[380px] w-full">
          <Layers
            layers={LIFECYCLE.map(({ name, values }, i) => ({
              name,
              values,
              fill:
                name === "Gone" ? "hsl(var(--hot))" : tone(toneAt(i, 3)).fill,
              onSelect: () => {},
            }))}
            labels={WEEKS_IN_FULL}
            ticks={WEEKS}
            unit="people"
            open={{ first: false, last: true, isNow: true }}
            onStretch={() => {}}
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Columns. A click takes the people of one">
        <div className="h-[300px] w-full">
          <Columns
            rows={DAYS.map((day) => ({ ...day, onSelect: () => {} }))}
            scale="Days"
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Clock, for the hours of a day, all week long or on one of its days. A click takes the people of an hour">
        <ClockDemo />
      </ComponentRow>

      <ComponentRow label="Beads, for everybody as if they were a hundred. When the split changes, the same people go from a pack to another">
        <BeadsDemo />
      </ComponentRow>

      <ComponentRow label="Bars. A number can take the people behind it">
        <Bars
          name="referrer"
          heads={["New people", "Then did it", "Share"]}
          rows={SOURCES}
          className="w-full"
        />
      </ComponentRow>

      <ComponentRow label="Compare. A click takes the people of a period">
        <div className="h-[260px] w-full">
          <Compare
            name="People per week"
            now={PEOPLE}
            before={PEOPLE_BEFORE}
            labels={WEEKS_IN_FULL}
            ticks={WEEKS}
            format={count}
            names={["These 6 weeks", "The 6 before"]}
            onSelect={() => {}}
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Compare, to look closer at some days: drag across them. Rings and Layers do it too">
        <ZoomDemo />
      </ComponentRow>

      <ComponentRow label="Compare, for one curve, with the one thing to look at">
        <div className="h-[240px] w-full">
          <Compare
            name="Events per week"
            now={ringsOf(PLANS).whole.values}
            labels={WEEKS_IN_FULL}
            ticks={WEEKS}
            format={count}
            mark={{ at: 3, text: "+31% in one week" }}
            open={{ first: false, last: true, isNow: true }}
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Compare, bare, for a value among others that has no size: an average. Nobody bought in a week: it has no number, and the line goes over it">
        <div className="h-[150px] w-full max-w-xs">
          <Compare
            bare
            name="Team: average price"
            now={[41, 44, 43, null, 52, 51]}
            labels={WEEKS_IN_FULL}
            ticks={WEEKS}
            format={count}
            colour={colourAt(0)}
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Flow. A click takes the people of a step, or those who stopped before it">
        <div className="w-full desk:h-[450px]">
          <Flow steps={STEPS} worst={2} onSelect={() => {}} />
        </div>
      </ComponentRow>

      <ComponentRow label="RingFlow, for the same steps when people are not all alike. A click on a group looks at it. It goes from left to right, or from top to bottom">
        <RingFlowDemo />
      </ComponentRow>

      <ComponentRow label="Thread, from some people to a part of them. A click on a row goes on with its people">
        <ThreadDemo />
      </ComponentRow>

      <ComponentRow label="Crowd, for each person: how often they came, and since when they are away. The days can be played">
        <CrowdDemo />
      </ComponentRow>
      <ComponentRow label="Hill, for how many in each period. A click takes one">
        <Hill
          points={MONTHS}
          onSelect={() => {}}
          className="w-full max-w-2xl"
        />
      </ComponentRow>

      <ComponentRow label="Cohorts. A click takes those who came back in a week">
        <div className="h-[230px] w-full pl-3.5">
          <Cohorts rows={COHORTS} unit="week" turn={2} onSelect={() => {}} />
        </div>
      </ComponentRow>

      <ComponentRow label="Curves">
        <div className="h-[230px] w-full max-w-md">
          <Curves
            sets={[
              {
                name: "Before",
                kind: "before",
                shares: [0.31, 0.27, 0.25, 0.22],
              },
              { name: "Since", kind: "since", shares: [0.45, 0.39] },
            ]}
            unit="week"
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Turn. What changed one day: red when it goes wrong, teal when it goes better">
        <div className="grid w-full gap-8 md:grid-cols-[1.6fr_1fr_1fr]">
          <Turn
            label="How often a checkout is paid, week after week"
            line={{
              points: [0.93, 0.95, 0.94, 0.92, 0.96, 0.52, 0.38, 0.44, 0.41],
              name: "Android 5.2",
            }}
            others={{
              points: [0.9, 0.91, 0.89, 0.9, 0.92, 0.9, 0.91, 0.9, 0.89],
              name: "elsewhere",
            }}
            since={{ at: 5, day: "Nov 16" }}
            format={percent}
            className="h-[150px]"
          />
          <Turn
            label="How many people came, week after week"
            line={{
              points: [30, 30, 29, 30, 28, 16, 9, 5, 2],
              name: "2 last week",
            }}
            since={{ at: 5, day: "Nov 16" }}
            format={(value) => `${value} people a week`}
            className="h-[150px]"
          />
          <Turn
            better
            label="How often a cart becomes an order, week after week"
            line={{
              points: [0.31, 0.3, 0.32, 0.3, 0.31, 0.38, 0.44, 0.47, 0.46],
              name: "everybody",
            }}
            others={{
              points: [0, 0, 0, 0, 0, 0.3, 0.52, 0.6, 0.62],
              name: "part with version 2.0",
            }}
            since={{ at: 5, day: "Nov 16" }}
            format={percent}
            className="h-[150px]"
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Ways">
        <div className="h-[330px] w-full">
          <Ways rows={WAYS} common="Created project" onOpen={() => {}} />
        </div>
      </ComponentRow>

      <ComponentRow label="WayTree">
        <div className="h-[330px] w-full">
          <WayTree root={TREE} fill={colourOf} />
        </div>
      </ComponentRow>

      <ComponentRow label="Life">
        <Life
          events={[
            { at: 0, name: "Signed up", label: "Signed up" },
            ...[4, 5, 9, 11, 16, 22, 23, 30].map((at) => ({
              at,
              name: "Completed task",
            })),
            { at: 34, name: "Left comment", label: "First comment" },
          ]}
          fill={colourOf}
          className="w-full"
        />
      </ComponentRow>

      <ComponentRow label="YearStrip">
        <YearStripDemo />
      </ComponentRow>

      <ComponentRow label="Small ones: MiniFlow, MiniCohorts, Ranks">
        <div className="grid w-full gap-8 sm:grid-cols-3">
          <MiniFlow steps={STEPS} worst={2} />
          <MiniCohorts rows={COHORTS} unit="week" turn={2} />
          <Ranks
            rows={EVENTS.map(({ name, values }) => ({
              name,
              value: values[5],
            }))}
            onSelect={() => {}}
          />
        </div>
      </ComponentRow>
    </ComponentSection>
  );
}
