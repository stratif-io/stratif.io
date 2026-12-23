import { useTheme } from "@/hooks/useTheme";
import { PageShell } from "@/features/shared/PageShell";
import { STORIES } from "@/features/shared/scenario";
import { StoryCard } from "./StoryCard";

export function StoriesPage() {
  const theme = useTheme();
  return (
    <PageShell title="Product analytics, one person at a time" theme={theme}>
      <h1 className="text-xl font-semibold tracking-tight">
        Product analytics, one person at a time
      </h1>
      <p className="max-w-3xl text-sm text-muted-foreground">
        Open a story and follow one person: they come, use the product, come
        back, leave. Then bring ten, a thousand, ten thousand of them, and see
        retention, DAU and MAU appear. Facts have a source. The settings are our
        estimates, chosen to show the shape of what happened: they are not data
        of these companies.
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {STORIES.map((story) => (
          <StoryCard key={story.id} story={story} />
        ))}
      </div>
    </PageShell>
  );
}
