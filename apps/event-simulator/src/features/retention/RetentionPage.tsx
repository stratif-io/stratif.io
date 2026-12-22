import { useMemo, useState } from "react";
import { Button } from "@stratif-io/design-system";
import { useTheme } from "@/hooks/useTheme";
import { leavingAfter, retention, staying } from "@/model/retention";
import { countUsers, drawUsers } from "@/model/users";
import { ConceptSliders } from "@/features/shared/ConceptSliders";
import { Curve } from "@/features/shared/Curve";
import { DayBar } from "@/features/shared/DayBar";
import { DayTable } from "@/features/shared/DayTable";
import { change, percent, wholePercent } from "@/features/shared/format";
import {
  Columns,
  CrowdArea,
  Maths,
  PageShell,
} from "@/features/shared/PageShell";
import { DAYS, useDays } from "@/features/shared/useDays";
import { useGroup } from "@/features/shared/useGroup";
import { useScenario } from "@/features/shared/useScenario";
import { Crowd, type Group } from "./Crowd";
import { Formulas } from "./Formulas";
import { Loyalty } from "./Loyalty";

const USERS = 1000;
// The first crowd: an ordinary one, close to what the formulas expect.
const FIRST_CROWD = 3;
const RETENTION = ["leaveFirstDay", "difference", "activity"] as const;

export function RetentionPage() {
  const theme = useTheme();
  const state = useScenario();
  const { scenario: settings, before, move, story } = state;
  const days = useDays(7);
  const { day } = days;
  const [seed, setSeed] = useState(FIRST_CROWD);
  const [sorted, setSorted] = useState(true);
  const { group, stepProps } = useGroup<Group>();

  const users = useMemo(
    () => drawUsers(settings, USERS, seed),
    [settings, seed],
  );
  const counts = useMemo(
    () =>
      Array.from({ length: DAYS + 1 }, (_, d) =>
        countUsers(users, d, settings.activity),
      ),
    [users, settings.activity],
  );
  const counted = counts.map((count) => count.active / USERS);
  const expected = retention(settings, DAYS);
  const previous = before ? retention(before, DAYS) : undefined;
  const survival = staying(settings, DAYS);

  return (
    <PageShell
      path="/retention"
      title="1,000 new users, and the maths they follow"
      lead="Each dot is one person. Every formula predicts a group of dots: choose a formula to see its group, and compare. Weekends and moments are left to Active users."
      theme={theme}
      told={{ state, look: story.look.retention }}
    >
      <Columns>
        <CrowdArea>
          <DayBar days={days} onOtherPeople={() => setSeed(seed + 1)}>
            <Button
              size="sm"
              variant={sorted ? "secondary" : "outline"}
              aria-pressed={sorted}
              className="hidden sm:inline-flex"
              onClick={() => setSorted(!sorted)}
            >
              Line up by loyalty
            </Button>
          </DayBar>
          <Crowd
            users={users}
            day={day}
            activity={settings.activity}
            group={group}
            sorted={sorted}
          />
        </CrowdArea>
        <ConceptSliders
          concepts={RETENTION}
          settings={settings}
          onMove={move}
        />
        <Maths>
          <Curve
            lines={[
              {
                color: "hsl(var(--primary))",
                expected,
                before: previous,
                counted,
              },
            ]}
            day={day}
            max={1}
            format={wholePercent}
            caption="Retention."
          />
          <Formulas
            settings={settings}
            before={before}
            day={day}
            count={counts[day]}
            size={USERS}
            stepProps={stepProps}
          />
          <Loyalty settings={settings} users={users} day={day} />
        </Maths>
      </Columns>
      <DayTable
        columns={{
          Churn: (d) => (d ? percent(leavingAfter(settings, d - 1)) : "—"),
          Survival: (d) => percent(survival[d]),
          Retention: (d) => percent(expected[d]),
          Change: (d) => (previous ? change(expected[d], previous[d]) : "—"),
          Counted: (d) => percent(counted[d]),
        }}
        day={day}
        onDayChange={days.chooseDay}
      />
    </PageShell>
  );
}
