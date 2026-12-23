// The titles: the larger the letters, the narrower they are set (see index.css)
export const TYPOGRAPHY = {
  pageTitle: "type-title",
  sectionTitle:
    "text-xl font-[640] leading-tight tracking-[-0.01em] [font-stretch:88%]",
  cardTitle: "text-[15px] font-[640]",
} as const;

// TanStack Query stale times
export const QUERY_STALE_TIME = {
  default: 5 * 60 * 1000, // 5 minutes — standard analytics data
  short: 60 * 1000, // 1 minute — frequently changing data
  never: Infinity, // Static data (e.g. schema metadata)
} as const;
