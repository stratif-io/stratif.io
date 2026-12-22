import { useId, useMemo } from "react";
import { Badge } from "@stratif-io/design-system";
import { scenarioOf, type Story } from "@/features/shared/scenario";
import { DAYS } from "@/features/shared/useDays";
import { activeUsers } from "@/model/audience";

const KINDS: Record<string, string> = {
  success: "Growth",
  churn: "Churn",
  funnel: "Funnel",
};

const PAGES = [
  { path: "/active-users", name: "Active users" },
  { path: "/retention", name: "Retention" },
  { path: "/session", name: "Sessions" },
];

export function StoryCard({ story }: { story: Story }) {
  const title = useId();
  const { name, kind, when, tagline, facts } = story;
  return (
    <article
      aria-labelledby={title}
      className="flex flex-col rounded-lg border bg-card p-4 text-sm"
    >
      <header className="flex items-baseline gap-2">
        <h2 id={title} className="text-base font-semibold">
          {name}
        </h2>
        <span className="text-xs text-muted-foreground">{when}</span>
        <Badge variant="secondary" className="ml-auto">
          {KINDS[kind]}
        </Badge>
      </header>
      <p className="font-medium">{tagline}</p>
      <DailyUsers story={story} />
      <p className="mt-2 text-muted-foreground">{story.story}</p>
      {facts.map(({ text, source, url }) => (
        <p key={url} className="mt-2 border-l-2 pl-2.5">
          {text}{" "}
          <a
            href={url}
            className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {source}
          </a>
        </p>
      ))}
      <nav
        aria-label={`Pages about ${name}`}
        className="mt-auto flex gap-4 pt-3 font-medium text-primary"
      >
        {PAGES.map((page) => (
          <a
            key={page.path}
            href={`${page.path}?story=${story.id}`}
            className="hover:underline"
          >
            {page.name}
          </a>
        ))}
      </nav>
    </article>
  );
}

const WIDTH = 300;
const HEIGHT = 56;

/** The DAU of the model, with its moments in grey. */
function DailyUsers({ story }: { story: Story }) {
  const { daily, moments } = useMemo(() => {
    const scenario = scenarioOf(story);
    return {
      daily: activeUsers(scenario, DAYS).daily,
      moments: scenario.moments,
    };
  }, [story]);
  const X = (day: number) => (day / DAYS) * WIDTH;
  const highest = Math.max(...daily);
  const line = daily
    .map(
      (users, day) => `${X(day)},${HEIGHT - (users / highest) * (HEIGHT - 4)}`,
    )
    .join(" ");
  return (
    <figure className="mt-3">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="block h-14 w-full border-b"
        aria-hidden
      >
        {moments.map((moment, i) => (
          <rect
            key={i}
            x={X(moment.day)}
            width={X(Math.min(moment.days, DAYS - moment.day))}
            height={HEIGHT}
            className="fill-foreground/[0.07]"
          />
        ))}
        <polygon
          points={`0,${HEIGHT} ${line} ${WIDTH},${HEIGHT}`}
          className="fill-primary/15"
        />
        <polyline
          points={line}
          fill="none"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
          className="stroke-primary"
        />
      </svg>
      <figcaption className="mt-0.5 text-xs text-muted-foreground">
        Active users, 90 days of the model
      </figcaption>
    </figure>
  );
}
