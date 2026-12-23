import { useState } from "react";
import { Segmented } from "@stratif-io/design-system";
import { ConceptSliders } from "@/features/shared/ConceptSliders";
import type { ScenarioState } from "@/features/shared/useScenario";
import type { JourneyStep } from "@/model/journey";
import { JourneySliders } from "./JourneySliders";
import { Moments } from "./Moments";
import { WhatToFix } from "./WhatToFix";

const CONCEPTS = [
  "leaveFirstDay",
  "difference",
  "activity",
  "invites",
  "weekend",
  "sessions",
] as const;

const PARTS = [
  { value: "days", label: "Day after day" },
  { value: "session", label: "In a session" },
];

interface Props extends Pick<ScenarioState, "story" | "scenario" | "move"> {
  /** Where a new moment starts. */
  day: number;
}

/** Everything that can be changed, next to what it changes. */
export function Settings({ story, scenario, move, day }: Props) {
  const [part, setPart] = useState("days");
  const { journey, moments, days } = scenario;
  const adjust = (i: number, what: keyof JourneyStep, changed: JourneyStep) =>
    move(`${i} ${what}`, {
      journey: journey.map((step, j) => (i === j ? changed : step)),
    });

  return (
    <section
      aria-label="Settings"
      className="space-y-4 rounded-lg border bg-muted/40 p-4 lg:sticky lg:top-3 lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto"
    >
      <Segmented options={PARTS} value={part} onChange={setPart} />
      {part === "days" ? (
        <>
          <ConceptSliders
            concepts={CONCEPTS}
            settings={scenario}
            onMove={move}
          />
          <Moments
            moments={moments}
            day={day}
            days={days}
            start={story.start}
            onChange={(moments) => move("moments", { moments })}
          />
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{story.look.session}</p>
          <p className="text-xs text-muted-foreground">
            These are the arrows of a Markov chain: the next one only depends on
            where people are. One exception, the exit: the longer they have
            stayed, the less they leave.
          </p>
          <JourneySliders journey={journey} onAdjust={adjust} />
          <ConceptSliders
            concepts={["whales"]}
            settings={scenario}
            onMove={move}
          />
          <div className="border-t pt-3">
            <WhatToFix journey={journey} />
          </div>
        </>
      )}
    </section>
  );
}
