import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

export default defineConfig({
  site: "https://docs.stratif.io",
  // Pages that changed names: their old addresses are in bookmarks and search engines.
  redirects: {
    "/analytics/global-filters": "/analytics/asking-a-question/",
    "/analytics/mission-control": "/analytics/overview/",
    "/analytics/sql-studio": "/analytics/sql/",
    "/demo/sample-data": "/event-simulator/sample-data/",
    "/features/events": "/analytics/events/",
    "/features/funnel": "/analytics/funnel/",
    "/features/global-filters": "/analytics/asking-a-question/",
    "/features/mission-control": "/analytics/overview/",
    "/features/paths": "/analytics/paths/",
    "/features/people": "/analytics/people/",
    "/features/pivot": "/analytics/pivot/",
    "/features/retention": "/analytics/retention/",
    "/features/sql-studio": "/analytics/sql/",
    "/features/trends": "/analytics/trends/",
    "/getting-started/configuration": "/analytics/configuration/",
    "/getting-started/connecting-a-warehouse":
      "/analytics/connecting-a-warehouse/",
    "/getting-started/installation": "/analytics/installation/",
  },
  integrations: [
    starlight({
      title: "stratif.io",
      logo: {
        light: "./src/assets/logo-light.svg",
        dark: "./src/assets/logo-dark.svg",
        replacesTitle: true,
      },
      favicon: "/favicon.svg",
      customCss: ["./src/styles/custom.css"],
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/stratif-io/stratif.io",
        },
      ],
      sidebar: [
        { label: "Introduction", slug: "" },
        {
          label: "Analytics",
          items: [
            {
              label: "Get started",
              items: [
                { label: "Installation", slug: "analytics/installation" },
                { label: "Configuration", slug: "analytics/configuration" },
                {
                  label: "Connecting a warehouse",
                  slug: "analytics/connecting-a-warehouse",
                },
              ],
            },
            {
              label: "Ask questions",
              items: [
                {
                  label: "Asking a question",
                  slug: "analytics/asking-a-question",
                },
                { label: "Overview", slug: "analytics/overview" },
                { label: "Thread", slug: "analytics/thread" },
                { label: "Trends", slug: "analytics/trends" },
                { label: "Funnel", slug: "analytics/funnel" },
                { label: "Cohorts", slug: "analytics/retention" },
                { label: "Loyalty", slug: "analytics/loyalty" },
                { label: "Paths", slug: "analytics/paths" },
                { label: "More questions", slug: "analytics/more-questions" },
                { label: "People", slug: "analytics/people" },
                { label: "Events", slug: "analytics/events" },
                { label: "Pivot", slug: "analytics/pivot" },
                { label: "SQL", slug: "analytics/sql" },
                { label: "API", slug: "analytics/api" },
              ],
            },
          ],
        },
        {
          label: "Event Simulator",
          items: [
            { label: "Sample data", slug: "event-simulator/sample-data" },
            {
              label: "Generating sample data",
              slug: "event-simulator/seeding",
            },
          ],
        },
      ],
    }),
  ],
});
