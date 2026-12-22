import { useMemo, useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import {
  activeUsers,
  activityUntil,
  countAudience,
  drawAudience,
  newUsers,
  type AudienceSettings,
} from "@/model/audience";
import { ConceptSliders } from "@/features/shared/ConceptSliders";
import { Curve } from "@/features/shared/Curve";
import { DayBar } from "@/features/shared/DayBar";
import { DayTable } from "@/features/shared/DayTable";
import {
  change,
  people,
  percent,
  roundUp,
  shortPeople,
} from "@/features/shared/format";
import {
  Columns,
  CrowdArea,
  Maths,
  PageShell,
} from "@/features/shared/PageShell";
import { DAYS, useDays } from "@/features/shared/useDays";
import { useGroup } from "@/features/shared/useGroup";
import { useScenario } from "@/features/shared/useScenario";
import { AudienceCrowd, type Group } from "./AudienceCrowd";
import { MONTHLY, TODAY } from "./colors";
import { Formulas } from "./Formulas";
import { Moments } from "./Moments";
import { WhoIsMonthly } from "./WhoIsMonthly";

// The first crowd: an ordinary one, close to what the formulas expect.
const FIRST_CROWD = 10;
const AUDIENCE = [
  "arrivals",
  "invites",
  "leaveFirstDay",
  "difference",
  "activity",
  "weekend",
] as const;

const expect = (settings: AudienceSettings) => ({
  joined: newUsers(settings, DAYS),
  ...activeUsers(settings, DAYS),
});
export type Expected = ReturnType<typeof expect>;

export function AudiencePage() {
  const theme = useTheme();
  const state = useScenario();
  const { scenario: settings, before, move, story } = state;
  const days = useDays(60);
  const { day } = days;
  const [seed, setSeed] = useState(FIRST_CROWD);
  const { group, stepProps } = useGroup<Group>();

  const members = useMemo(
    () => drawAudience(settings, DAYS, seed),
    [settings, seed],
  );
  const counts = useMemo(
    () => countAudience(settings, members, DAYS),
    [settings, members],
  );
  const activity = useMemo(() => activityUntil(settings, DAYS), [settings]);
  const now = useMemo(() => expect(settings), [settings]);
  const then = useMemo(() => before && expect(before), [before]);
  const stickiness = (d: number) => now.daily[d] / now.monthly[d];

  return (
    <PageShell
      path="/active-users"
      title="Active users: what every day of sign-ups leaves behind"
      lead="Each dot is one person, above the day they signed up. DAU and MAU add up what is left of every column."
      theme={theme}
      told={{ state, look: story.look.audience }}
    >
      <Columns>
        <CrowdArea>
          <DayBar days={days} onOtherPeople={() => setSeed(seed + 1)} />
          <AudienceCrowd
            members={members}
            day={day}
            activity={activity}
            moments={settings.moments}
            group={group}
            count={counts[day]}
          />
        </CrowdArea>
        <div className="space-y-4 lg:col-start-1">
          <ConceptSliders
            concepts={AUDIENCE}
            settings={settings}
            onMove={move}
          />
          <Moments
            moments={settings.moments}
            day={day}
            onChange={(moments) => move("moments", { moments })}
          />
        </div>
        <Maths>
          <Curve
            lines={[
              {
                color: MONTHLY,
                expected: now.monthly,
                before: then?.monthly,
                counted: counts.map((count) => count.monthly),
              },
              {
                color: TODAY,
                expected: now.daily,
                before: then?.daily,
                counted: counts.map((count) => count.daily),
              },
            ]}
            moments={settings.moments}
            day={day}
            max={roundUp(Math.max(...now.monthly, ...(then?.monthly ?? [])))}
            format={shortPeople}
            caption="MAU, DAU."
          />
          <Formulas
            settings={settings}
            now={now}
            then={then}
            day={day}
            count={counts[day]}
            stepProps={stepProps}
          />
          <WhoIsMonthly count={counts[day]} settings={settings} />
        </Maths>
      </Columns>
      <DayTable
        columns={{
          "New users": (d) => people(now.joined[d]),
          DAU: (d) => people(now.daily[d]),
          MAU: (d) => people(now.monthly[d]),
          Stickiness: (d) => percent(stickiness(d)),
          Change: (d) =>
            then ? change(stickiness(d), then.daily[d] / then.monthly[d]) : "—",
          "DAU counted": (d) => people(counts[d].daily),
          "MAU counted": (d) => people(counts[d].monthly),
        }}
        day={day}
        onDayChange={days.chooseDay}
      />
    </PageShell>
  );
}
