import { useMemo } from "react";
import { GONE, LEFT, loyaltyColor } from "@/features/shared/colors";
import { useCanvas } from "@/features/shared/useCanvas";
import { countUsers, statusOn, type Status, type User } from "@/model/users";

/** The formula whose group of dots is lit. */
export type Group = "churn" | "survival" | "retention";

const LIT: Record<Group, Status[]> = {
  churn: ["left"],
  survival: ["active", "away"],
  retention: ["active"],
};

function look(status: Status, group: Group | null) {
  if (status === "gone") return { size: 0.13, opacity: 1 };
  const lit = !group || LIT[group].includes(status);
  if (!lit) return { size: status === "left" ? 0.13 : 0.36, opacity: 0.15 };
  const faded = status === "away" && group !== "survival";
  return { size: 0.36, opacity: faded ? 0.28 : 1 };
}

interface Props {
  users: User[];
  day: number;
  activity: number;
  group: Group | null;
  sorted: boolean;
}

/** One dot per user. */
export function Crowd({ users, day, activity, group, sorted }: Props) {
  const ordered = useMemo(
    () => (sorted ? [...users].sort((a, b) => a.leaving - b.leaving) : users),
    [users, sorted],
  );

  // On a small screen the crowd is low, to leave room for the formulas.
  const columnsIn = (width: number) =>
    width < 600 || window.innerHeight < 800 ? 50 : 40;

  const { ref, height } = useCanvas(
    (width) =>
      (width / columnsIn(width)) * Math.ceil(users.length / columnsIn(width)),
    (context, width, paint) => {
      const columns = columnsIn(width);
      const cell = width / columns;
      ordered.forEach((user, i) => {
        const status = statusOn(user, day, activity);
        const { size, opacity } = look(status, group);
        const small = size < 0.2;
        context.beginPath();
        context.arc(
          ((i % columns) + 0.5) * cell,
          (Math.floor(i / columns) + 0.5) * cell,
          cell * size,
          0,
          7,
        );
        context.globalAlpha = small ? 1 : opacity;
        context.fillStyle = paint(
          small ? GONE : status === "left" ? LEFT : loyaltyColor(user.leaving),
        );
        context.fill();
      });
    },
  );

  const { active, here, left } = countUsers(users, day, activity);
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={`Day ${day}: ${active} active, ${here - active} away, ${users.length - here} churned, ${left} of them today`}
      className="block w-full"
      style={{ height: height || undefined }}
    />
  );
}
