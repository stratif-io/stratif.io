import { useId, useMemo } from "react";
import { Badge } from "@stratif-io/design-system";
import { namePeriod } from "@/features/shared/dates";
import {
  scenarioOf,
  settingsFor,
  type Story,
} from "@/features/shared/scenario";
import { expectAudience } from "@/model/audience";

const KINDS: Record<string, string> = {
  success: "Growth",
  churn: "Churn",
  funnel: "Funnel",
};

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
      <a
        href={`/play?story=${story.id}`}
        aria-label={`Play the story of ${name}`}
        className="mt-auto pt-3 font-medium text-primary hover:underline"
      >
        Follow the first person
      </a>
    </article>
  );
}

const WIDTH = 300;
const HEIGHT = 56;

/** The DAU of the model, with its moments in grey. */
function DailyUsers({ story }: { story: Story }) {
  const { daily, moments, days } = useMemo(() => {
    const scenario = scenarioOf(story);
    return {
      daily: expectAudience(
        settingsFor({ story, people: 1000 }, scenario),
        scenario.days - 1,
      ).daily,
      ...scenario,
    };
  }, [story]);
  const X = (day: number) => (day / days) * WIDTH;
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
            width={X(Math.min(moment.days, days - moment.day))}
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
        Active users of the model, {namePeriod(story.start, days)}
      </figcaption>
    </figure>
  );
}
