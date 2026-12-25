import { useState } from "react";
import {
  Bars,
  Cohorts,
  Columns,
  Compare,
  Curves,
  Flow,
  Layers,
  Life,
  MiniCohorts,
  MiniFlow,
  Ranks,
  WayTree,
  Ways,
  YearStrip,
  count,
  heat,
  tone,
  toneAt,
  type Paint,
  type Tone,
} from "@stratif-io/design-system";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";
import {
  COHORTS,
  DAYS,
  EVENTS,
  LIFECYCLE,
  PEOPLE,
  PEOPLE_BEFORE,
  SOURCES,
  STEPS,
  TREE,
  WAYS,
  WEEKS,
  WEEKS_IN_FULL,
} from "../data";

const TONES: Tone[] = [1, 2, 3, 4, 5, 6, 7, 8, "other"];
const SHARES = [0, 0.2, 0.4, 0.6, 0.8, 1];

const paintOf = (name: string) => {
  const rank = EVENTS.findIndex((event) => event.name === name);
  return tone(toneAt(rank, EVENTS.length));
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

export function FiguresSection() {
  return (
    <ComponentSection
      id="figures"
      title="Figures"
      note="One hue, from deep to light. The warm colour is for the one thing to look at. Names stand next to what they name."
    >
      <ComponentRow label="tone(rank), for what has a name">
        <div className="flex w-full max-w-2xl">
          {TONES.map((name) => (
            <Swatch key={name} paint={tone(name)}>
              {String(name)}
            </Swatch>
          ))}
        </div>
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

      <ComponentRow label="Layers">
        <div className="h-[380px] w-full">
          <Layers
            layers={EVENTS.map(({ name, values }) => ({
              name,
              values,
              fill: paintOf(name).fill,
            }))}
            labels={WEEKS_IN_FULL}
            ticks={WEEKS}
            unit="events"
            mark={{ at: 4, text: "+7% in one week" }}
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Layers, with what is gone under the ground">
        <div className="h-[380px] w-full">
          <Layers
            layers={LIFECYCLE.map(({ name, values }, i) => ({
              name,
              values,
              fill:
                name === "Gone" ? "hsl(var(--hot))" : tone(toneAt(i, 3)).fill,
            }))}
            labels={WEEKS_IN_FULL}
            ticks={WEEKS}
            unit="people"
            open={{ first: false, last: true, isNow: true }}
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Columns">
        <div className="h-[300px] w-full">
          <Columns rows={DAYS} scale="Days" />
        </div>
      </ComponentRow>

      <ComponentRow label="Bars">
        <Bars
          name="referrer"
          heads={["New people", "Then did it", "Share"]}
          rows={SOURCES}
          className="w-full"
        />
      </ComponentRow>

      <ComponentRow label="Compare">
        <div className="h-[260px] w-full">
          <Compare
            name="People per week"
            now={PEOPLE}
            before={PEOPLE_BEFORE}
            labels={WEEKS_IN_FULL}
            ticks={WEEKS}
            format={count}
            names={["These 6 weeks", "The 6 before"]}
          />
        </div>
      </ComponentRow>

      <ComponentRow label="Flow">
        <div className="w-full desk:h-[450px]">
          <Flow steps={STEPS} worst={2} />
        </div>
      </ComponentRow>

      <ComponentRow label="Cohorts">
        <div className="h-[230px] w-full pl-3.5">
          <Cohorts rows={COHORTS} unit="week" turn={2} />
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

      <ComponentRow label="Ways">
        <div className="h-[330px] w-full">
          <Ways rows={WAYS} common="Created project" onOpen={() => {}} />
        </div>
      </ComponentRow>

      <ComponentRow label="WayTree">
        <div className="h-[330px] w-full">
          <WayTree root={TREE} paint={paintOf} />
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
          fill={(name) => paintOf(name).fill}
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
          />
        </div>
      </ComponentRow>
    </ComponentSection>
  );
}
