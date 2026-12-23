import type { MetricKey } from "@/features/preview/formulaRegistry";
import type { GhostLine } from "@/features/preview/KpiChart";
import type { TwinOutput } from "@/lib/api/simulation";
import { formatNum } from "@/lib/format";
import { LINE_COLOR } from "./lineColors";

const fn = (v: number) => formatNum(Math.round(v));
const pct = (v: number) => `${Math.round(v * 100)}%`;
const fix1 = (v: number) => v.toFixed(1);

export interface DailyRow {
  day: number;
  formula: string;
  computation: string;
  result: string;
}

export function buildDailyRows(
  metricKey: MetricKey,
  out: TwinOutput,
  depth: number,
): DailyRow[] {
  const n = out.activeUsers.length;
  return Array.from({ length: n }, (_, i) => {
    const day = i + 1;
    switch (metricKey) {
      case "activeUsers": {
        const prev = i === 0 ? 0 : out.activeUsers[i - 1];
        const nu = out.newUsers[i];
        const ch = out.churnedUsers[i];
        const re = out.reactivatedUsers[i];
        return {
          day,
          formula: `DAU(${i})=${fn(prev)} + N(${day})=${fn(nu)} − C(${day})=${fn(ch)} + R(${day})=${fn(re)}`,
          computation: `${fn(prev)} + ${fn(nu)} − ${fn(ch)} + ${fn(re)}`,
          result: fn(out.activeUsers[i]),
        };
      }
      case "newUsers": {
        const rate = out.pipeline.virality[i] ?? 0;
        return {
          day,
          formula: `V(${day})=${fix1(rate)}`,
          computation: `Poisson(${fix1(rate)})`,
          result: fn(out.newUsers[i]),
        };
      }
      case "events":
        return {
          day,
          formula: `DAU(${day}) × d`,
          computation: `${fn(out.activeUsers[i])} × ${depth}`,
          result: fn(out.events[i]),
        };
      case "stickiness": {
        const dau = out.activeUsers[i];
        const mau =
          out.stickiness[i] !== null && dau > 0
            ? Math.round(dau / out.stickiness[i]!)
            : 0;
        return {
          day,
          formula: `DAU(${day}) / MAU(${day})`,
          computation: `${fn(dau)} / ${fn(mau)}`,
          result:
            out.stickiness[i] !== null
              ? `${(out.stickiness[i]! * 100).toFixed(1)}%`
              : "—",
        };
      }
      case "totalUsers":
        return {
          day,
          formula: `Σ N_c through d${day}`,
          computation: `+${fn(out.newUsers[i])}`,
          result: fn(out.totalUsers[i]),
        };
      case "churnedUsers":
        return {
          day,
          formula: `Σ Poisson(N_c · ΔS[k])`,
          computation: `cohorts × p_churn`,
          result: fn(out.churnedUsers[i]),
        };
      case "reactivatedUsers":
        return {
          day,
          formula: `Σ C_c · r · δ^(n-1)`,
          computation: `dormant × decay`,
          result: fn(out.reactivatedUsers[i]),
        };
      default: {
        const _exhaustive: never = metricKey;
        throw new Error(`Unhandled metricKey: ${_exhaustive}`);
      }
    }
  });
}

export function valuesFor(
  metricKey: MetricKey,
  out: TwinOutput,
): (number | null)[] {
  switch (metricKey) {
    case "events":
      return out.events;
    case "activeUsers":
      return out.activeUsers;
    case "newUsers":
      return out.newUsers;
    case "stickiness":
      return out.stickiness.map((v) => (v === null ? null : v * 100));
    case "totalUsers":
      return out.totalUsers;
    case "churnedUsers":
      return out.churnedUsers;
    case "reactivatedUsers":
      return out.reactivatedUsers;
  }
}

export function ghostLinesFor(
  metricKey: MetricKey,
  out: TwinOutput,
): GhostLine[] {
  switch (metricKey) {
    case "activeUsers":
      return [
        {
          key: "g_new",
          label: "New users",
          values: out.newUsers,
          color: LINE_COLOR.newUsers,
        },
        {
          key: "g_churn",
          label: "Churned",
          values: out.churnedUsers,
          color: LINE_COLOR.churnedUsers,
        },
        {
          key: "g_react",
          label: "Reactivated",
          values: out.reactivatedUsers,
          color: LINE_COLOR.reactivatedUsers,
        },
      ];
    case "events":
      return [
        {
          key: "g_dau",
          label: "Active users",
          values: out.activeUsers,
          color: LINE_COLOR.activeUsers,
        },
      ];
    case "totalUsers":
      return [
        {
          key: "g_new",
          label: "New users/day",
          values: out.newUsers,
          color: LINE_COLOR.newUsers,
        },
      ];
    case "stickiness": {
      const mauValues =
        out.mau.length > 0
          ? out.mau.map((v) => (v > 0 ? v : null))
          : out.activeUsers.map((dau, i) => {
              const s = out.stickiness[i];
              return s !== null && s > 0 ? dau / s : null;
            });
      return [
        {
          key: "g_dau",
          label: "DAU — daily active users",
          values: out.activeUsers,
          color: LINE_COLOR.activeUsers,
        },
        {
          key: "g_mau",
          label: "MAU — monthly active users",
          values: mauValues,
          color: LINE_COLOR.mau,
        },
      ];
    }
    case "churnedUsers":
      return [
        {
          key: "g_react",
          label: "Reactivated",
          values: out.reactivatedUsers,
          color: LINE_COLOR.reactivatedUsers,
        },
      ];
    case "reactivatedUsers":
      return [
        {
          key: "g_churn",
          label: "Churned",
          values: out.churnedUsers,
          color: LINE_COLOR.churnedUsers,
        },
      ];
    case "newUsers":
      return [
        {
          key: "g_growth",
          label: "G(t) — growth curve",
          values: out.pipeline.growth,
          color: LINE_COLOR.growth,
        },
        {
          key: "g_season",
          label: "S(t) — after seasonality",
          values: out.pipeline.seasonality,
          color: LINE_COLOR.seasonality,
        },
        {
          key: "g_anom",
          label: "A — after anomalies",
          values: out.pipeline.anomalies,
          color: LINE_COLOR.anomalies,
        },
        {
          key: "g_jitter",
          label: "J — after jitter",
          values: out.pipeline.jitter,
          color: LINE_COLOR.jitter,
        },
        {
          key: "g_viral",
          label: "V — after virality",
          values: out.pipeline.virality,
          color: LINE_COLOR.virality,
        },
        {
          key: "g_active",
          label: "Active users",
          values: out.activeUsers,
          color: LINE_COLOR.activeUsers,
        },
      ];
  }
}

// Suppress unused warning — pct is available for callers if needed
export { pct };
