import { useMemo } from "react";
import { presenceOn, type Member } from "@/model/audience";
import type { Moment } from "@/model/moments";
import { useCanvas } from "@/features/shared/useCanvas";
import { DAYS } from "@/features/shared/useDays";
import { MONTHLY, TODAY, UNSEEN } from "./colors";

/** The formula whose group of dots is lit. */
export type Group = "joined" | "daily" | "monthly" | "stickiness";

const LOOK = {
  today: { color: TODAY, size: 0.4 },
  month: { color: MONTHLY, size: 0.4 },
  unseen: { color: UNSEEN, size: 0.2 },
};

function isLit(presence: keyof typeof LOOK, isNew: boolean, group: Group) {
  if (group === "joined") return isNew;
  if (group === "daily") return presence === "today";
  return presence !== "unseen";
}

interface Props {
  members: Member[];
  day: number;
  /** Chance of being active on each day, for those who stay. */
  activity: number[];
  moments: Moment[];
  group: Group | null;
  count: { daily: number; monthly: number };
}

/** One dot per user, above the day they signed up. */
export function AudienceCrowd({
  members,
  day,
  activity,
  moments,
  group,
  count,
}: Props) {
  // The most lasting users at the bottom: each column melts from the top.
  const columns = useMemo(() => {
    const byDay = Array.from({ length: DAYS + 1 }, (): Member[] => []);
    for (const member of members) byDay[member.joined].push(member);
    for (const users of byDay) users.sort((a, b) => b.lifetime - a.lifetime);
    return byDay;
  }, [members]);
  const tallest = Math.max(...columns.map((users) => users.length));

  const { ref, height } = useCanvas(
    (width) => (width < 600 ? 170 : window.innerHeight < 800 ? 240 : 320),
    (context, width, paint) => {
      const cellWidth = width / columns.length;
      const cellHeight = Math.min(height / tallest, cellWidth * 1.3);
      const cell = Math.min(cellWidth, cellHeight);
      // Too many to tell apart: each user is then a thin slice of the column.
      const crowded = cellHeight < cellWidth / 2;
      context.fillStyle = paint("hsl(var(--foreground))");
      for (const moment of moments) {
        const x = moment.day * cellWidth;
        // Pale, not to hide the dots, under a clear edge.
        context.globalAlpha = 0.035;
        context.fillRect(x, 0, moment.days * cellWidth, height);
        context.globalAlpha = 0.4;
        context.fillRect(x, 0, moment.days * cellWidth, 3);
      }
      columns.slice(0, day + 1).forEach((users, joined) => {
        users.forEach((member, i) => {
          const presence = presenceOn(activity, member, day);
          const { color, size } = LOOK[presence];
          const lit = !group || isLit(presence, joined === day, group);
          context.globalAlpha = lit ? 1 : 0.15;
          context.fillStyle = paint(color);
          const x = (joined + 0.5) * cellWidth;
          const y = height - (i + 0.5) * cellHeight;
          if (crowded) {
            const wide = cellWidth * size * 2;
            context.fillRect(x - wide / 2, y, wide, cellHeight);
            return;
          }
          context.beginPath();
          context.arc(x, y, cell * size, 0, 7);
          context.fill();
        });
      });
    },
  );

  return (
    <figure>
      <canvas
        ref={ref}
        role="img"
        aria-label={`Day ${day}: ${count.daily} active today, ${count.monthly} in the last 30 days`}
        className="block w-full border-b"
        style={{ height }}
      />
      <figcaption className="mt-1 text-xs text-muted-foreground">
        <span className="flex justify-between">
          <span>Signed up on day 0</span>
          <span>day {DAYS}</span>
        </span>
        <span className="mt-1 flex flex-wrap gap-x-4">
          <Legend color={TODAY}>Active today</Legend>
          <Legend color={MONTHLY}>Active in the last 30 days</Legend>
          <Legend color={UNSEEN}>Not seen for 30 days</Legend>
        </span>
      </figcaption>
    </figure>
  );
}

const Legend = ({ color, children }: { color: string; children: string }) => (
  <span className="whitespace-nowrap">
    <span
      aria-hidden
      className="mr-1.5 inline-block size-2.5 rounded-full"
      style={{ background: color }}
    />
    {children}
  </span>
);
