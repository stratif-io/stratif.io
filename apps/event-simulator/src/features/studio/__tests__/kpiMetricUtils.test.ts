import { describe, it, expect } from "vitest";
import { ghostLinesFor } from "../kpiMetricUtils";
import { METRIC_PIPELINES } from "../kpiPipelineConfigs";
import { LINE_COLOR } from "../lineColors";
import type { TwinOutputWithLoading } from "@/features/preview/useTwinOutput";

function makeOut(
  overrides: Partial<TwinOutputWithLoading> = {},
): TwinOutputWithLoading {
  const n = 10;
  const zeros = Array(n).fill(0);
  return {
    isLoading: false,
    days: n,
    arrivals: zeros,
    pipeline: {
      growth: zeros,
      seasonality: zeros,
      anomalies: zeros,
      jitter: zeros,
      virality: zeros,
    },
    events: zeros,
    activeUsers: zeros,
    newUsers: zeros,
    churnedUsers: zeros,
    reactivatedUsers: zeros,
    stickiness: zeros,
    mau: zeros,
    totalUsers: zeros,
    arrivalCap: 1,
    reportScale: 1,
    ...overrides,
  };
}

describe("ghostLinesFor newUsers", () => {
  it("includes a seasonality ghost line", () => {
    const out = makeOut();
    const lines = ghostLinesFor("newUsers", out);
    const keys = lines.map((l) => l.key);
    expect(keys).toContain("g_season");
  });

  it("includes active users ghost line", () => {
    const out = makeOut();
    const lines = ghostLinesFor("newUsers", out);
    const keys = lines.map((l) => l.key);
    expect(keys).toContain("g_active");
  });

  it("orders pipeline lines: growth → seasonality → anomalies → jitter → virality", () => {
    const out = makeOut();
    const lines = ghostLinesFor("newUsers", out);
    const pipelineKeys = [
      "g_growth",
      "g_season",
      "g_anom",
      "g_jitter",
      "g_viral",
    ];
    const filtered = lines
      .filter((l) => pipelineKeys.includes(l.key))
      .map((l) => l.key);
    expect(filtered).toEqual(pipelineKeys);
  });
});

describe("colours", () => {
  it("one metric has one colour, whatever the card", () => {
    const activeUsers = ["events", "stickiness", "newUsers"] as const;
    const colors = activeUsers.map(
      (key) =>
        ghostLinesFor(key, makeOut()).find((l) => /active users/i.test(l.label))
          ?.color,
    );
    expect(colors).toEqual(Array(3).fill(LINE_COLOR.activeUsers));
  });

  it("the five steps of the new users have five colours", () => {
    const { growth, seasonality, anomalies, jitter, virality } = LINE_COLOR;
    const steps = [growth, seasonality, anomalies, jitter, virality];
    expect(new Set(steps).size).toBe(5);
  });

  it("a line, its formula and its column share their colour", () => {
    const { steps, intermediateCols } = METRIC_PIPELINES.stickiness!;
    const lines = ghostLinesFor("stickiness", makeOut());
    const expected = [LINE_COLOR.activeUsers, LINE_COLOR.mau];
    expect([
      lines.map((l) => l.color),
      steps.slice(0, 2).map((s) => s.color),
      intermediateCols.map((c) => c.color),
    ]).toEqual([expected, expected, expected]);
  });
});
