import { useMemo, useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import {
  activeUsers,
  countAudience,
  drawAudience,
  newUsers,
} from "@/model/audience";
import { ConceptSliders } from "@/features/shared/ConceptSliders";
import { CONCEPTS } from "@/features/shared/concepts";
import { Curve } from "@/features/shared/Curve";
import { DayBar } from "@/features/shared/DayBar";
import { DayTable } from "@/features/shared/DayTable";
import { change, people, percent, shortPeople } from "@/features/shared/format";
import {
  Columns,
  CrowdArea,
  Maths,
  PageShell,
} from "@/features/shared/PageShell";
import { DAYS, useDays } from "@/features/shared/useDays";
import { useGroup } from "@/features/shared/useGroup";
import { useLinkSettings } from "@/features/shared/useLinkSettings";
import { AudienceCrowd, type Group } from "./AudienceCrowd";
import { MONTHLY, TODAY } from "./colors";
import { Formulas } from "./Formulas";
import { WhoIsMonthly } from "./WhoIsMonthly";

const AUDIENCE = [
  "arrivals",
  "invites",
  "leaveFirstDay",
  "difference",
  "activity",
] as const;

/** 1016 → 1200: a round number that leaves the curve some room. */
function roundUp(value: number) {
  const unit = 10 ** Math.floor(Math.log10(value));
  return Math.ceil((value / unit) * 5) * (unit / 5);
}

export function AudiencePage() {
  const theme = useTheme();
  const { settings, before, move, search } = useLinkSettings(AUDIENCE);
  const days = useDays(60);
  const { day } = days;
  const [seed, setSeed] = useState(1);
  const { group, stepProps } = useGroup<Group>();

  const members = useMemo(
    () => drawAudience(settings, DAYS, seed),
    [settings, seed],
  );
  const counts = useMemo(
    () => countAudience(members, DAYS, settings.activity),
    [members, settings.activity],
  );
  const joined = newUsers(settings, DAYS);
  const { daily, monthly } = activeUsers(settings, DAYS);
  const previous = before ? activeUsers(before, DAYS) : undefined;
  const stickiness = (d: number) => daily[d] / monthly[d];

  const command = AUDIENCE.map(
    (concept) => `${CONCEPTS[concept].inLink}=${settings[concept]}`,
  ).join("&");

  return (
    <PageShell
      path="/active-users"
      title="Active users: what every day of sign-ups leaves behind"
      lead="Each dot is one person, above the day they signed up. DAU and MAU add up what is left of every column."
      theme={theme}
      search={search}
    >
      <Columns>
        <CrowdArea>
          <DayBar days={days} onOtherPeople={() => setSeed(seed + 1)} />
          <AudienceCrowd
            members={members}
            day={day}
            activity={settings.activity}
            group={group}
            count={counts[day]}
          />
        </CrowdArea>
        <ConceptSliders concepts={AUDIENCE} settings={settings} onMove={move} />
        <Maths>
          <Curve
            lines={[
              {
                color: MONTHLY,
                expected: monthly,
                before: previous?.monthly,
                counted: counts.map((count) => count.monthly),
              },
              {
                color: TODAY,
                expected: daily,
                before: previous?.daily,
                counted: counts.map((count) => count.daily),
              },
            ]}
            day={day}
            max={roundUp(Math.max(...monthly, ...(previous?.monthly ?? [])))}
            format={shortPeople}
            caption="MAU, DAU."
          />
          <Formulas
            settings={settings}
            before={before}
            day={day}
            count={counts[day]}
            stepProps={stepProps}
          />
          <WhoIsMonthly count={counts[day]} activity={settings.activity} />
        </Maths>
      </Columns>
      <DayTable
        columns={{
          "New users": (d) => people(joined[d]),
          DAU: (d) => people(daily[d]),
          MAU: (d) => people(monthly[d]),
          Stickiness: (d) => percent(stickiness(d)),
          Change: (d) =>
            previous
              ? change(stickiness(d), previous.daily[d] / previous.monthly[d])
              : "—",
          "DAU counted": (d) => people(counts[d].daily),
          "MAU counted": (d) => people(counts[d].monthly),
        }}
        day={day}
        onDayChange={days.chooseDay}
      />
      <details className="mt-3 border-t pt-3 text-sm">
        <summary className="cursor-pointer font-medium">
          Generate the events of these users
        </summary>
        <p className="mt-2 text-muted-foreground">
          The seeder of stratif.io draws users from the same settings, and
          writes their events in your database.{" "}
          <a
            className="underline underline-offset-4 hover:text-foreground"
            href="https://docs.stratif.io/event-simulator/seeding/"
          >
            How to use it
          </a>
        </p>
        <code className="mt-2 block select-all overflow-x-auto whitespace-nowrap rounded-md bg-muted px-3 py-2">
          {`uv run seed --audience "${command}"`}
        </code>
      </details>
    </PageShell>
  );
}
