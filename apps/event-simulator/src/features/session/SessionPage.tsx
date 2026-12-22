import { useMemo, useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import { activeUsers } from "@/model/audience";
import { drawSessions, readJourney, type JourneyStep } from "@/model/journey";
import { ConceptSliders } from "@/features/shared/ConceptSliders";
import { Curve } from "@/features/shared/Curve";
import { DayBar } from "@/features/shared/DayBar";
import { roundUp, shortPeople } from "@/features/shared/format";
import { Columns, Maths, PageShell } from "@/features/shared/PageShell";
import type { Scenario } from "@/features/shared/scenario";
import { DAYS, useDays } from "@/features/shared/useDays";
import { useGroup } from "@/features/shared/useGroup";
import { useScenario } from "@/features/shared/useScenario";
import { Formulas, type Group } from "./Formulas";
import { Funnel } from "./Funnel";
import { WhatToFix } from "./WhatToFix";

const SESSIONS = 1000;
// The first draw: an ordinary one, close to what the formulas expect.
const FIRST_DRAW = 10;

const expect = (scenario: Scenario) => {
  const { reach, events } = readJourney(scenario.journey);
  const { daily } = activeUsers(scenario, DAYS);
  const conversion = reach[reach.length - 1];
  return {
    reach,
    events,
    daily,
    conversion,
    perDay: daily.map((users) => users * scenario.sessions * conversion),
  };
};
export type Expected = ReturnType<typeof expect>;

export function SessionPage() {
  const theme = useTheme();
  const state = useScenario();
  const { scenario, before, move, story } = state;
  const { journey } = scenario;
  const days = useDays(60);
  const { day } = days;
  const [seed, setSeed] = useState(FIRST_DRAW);
  const { group, stepProps } = useGroup<Group>();

  const sessions = useMemo(
    () => drawSessions(journey, SESSIONS, seed),
    [journey, seed],
  );
  const now = useMemo(() => expect(scenario), [scenario]);
  const then = useMemo(() => before && expect(before), [before]);

  const adjust = (i: number, change: Partial<JourneyStep>) =>
    move(`${i} ${Object.keys(change)[0]}`, {
      journey: journey.map((step, j) =>
        i === j ? { ...step, ...change } : step,
      ),
    });

  return (
    <PageShell
      path="/session"
      title="1,000 sessions, and what a whole day makes of them"
      lead="Each dot is one session. It goes down from step to step, until it stops. The stronger the colour, the more times the step was done."
      theme={theme}
      told={{ state, look: story.look.session }}
    >
      <Columns>
        <section aria-label="Sessions" className="space-y-4">
          <div>
            <DayBar days={days} onOtherPeople={() => setSeed(seed + 1)} />
            <Funnel
              journey={journey}
              sessions={sessions}
              onlyConverted={group === "conversion" || group === "perDay"}
              onAdjust={adjust}
            />
          </div>
          <ConceptSliders
            concepts={["sessions"]}
            settings={scenario}
            onMove={move}
          />
        </section>
        <Maths>
          <Curve
            lines={[
              {
                color: "hsl(var(--primary))",
                expected: now.perDay,
                before: then?.perDay,
              },
            ]}
            moments={scenario.moments}
            day={day}
            max={roundUp(Math.max(...now.perDay, ...(then?.perDay ?? [])))}
            format={shortPeople}
            caption={`${journey[journey.length - 1].event} per day.`}
          />
          <Formulas
            scenario={scenario}
            now={now}
            then={then}
            day={day}
            sessions={sessions}
            stepProps={stepProps}
          />
          <WhatToFix scenario={scenario} now={now} day={day} />
        </Maths>
      </Columns>
    </PageShell>
  );
}
