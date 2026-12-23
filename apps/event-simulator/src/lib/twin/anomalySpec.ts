import type { SimEvent } from "@/types/simulation";

export interface AnomalyEffectField {
  key: string;
  label: string;
  default: number;
  min?: number;
  max?: number;
}

export interface AnomalyTypeSpec {
  type: string;
  label: string;
  cssVar: string;
  effectFields: AnomalyEffectField[];
  fixedEffect?: Record<string, number>;
}

export const ANOMALY_SPEC: Record<string, AnomalyTypeSpec> = {
  marketing_campaign: {
    type: "marketing_campaign",
    label: "Marketing campaign",
    cssVar: "--anomaly-marketing-campaign",
    effectFields: [
      { key: "arrivals", label: "arrivals ×", default: 2.0, min: 0.1, max: 20 },
    ],
  },
  product_launch: {
    type: "product_launch",
    label: "Product launch",
    cssVar: "--anomaly-product-launch",
    effectFields: [
      { key: "arrivals", label: "arrivals ×", default: 1.5, min: 0.1, max: 20 },
    ],
  },
  outage: {
    type: "outage",
    label: "Outage",
    cssVar: "--anomaly-outage",
    effectFields: [
      { key: "arrivals", label: "arrivals ×", default: 0.2, min: 0, max: 1 },
    ],
  },
  feature_release: {
    type: "feature_release",
    label: "Feature release",
    cssVar: "--anomaly-feature-release",
    effectFields: [
      {
        key: "arrivals",
        label: "arrivals ×",
        default: 1.25,
        min: 0.1,
        max: 10,
      },
    ],
  },
  seasonal: {
    type: "seasonal",
    label: "Seasonal",
    cssVar: "--anomaly-seasonal",
    effectFields: [
      { key: "arrivals", label: "arrivals ×", default: 1.4, min: 0.1, max: 10 },
    ],
  },
  total_outage: {
    type: "total_outage",
    label: "Total outage",
    cssVar: "--anomaly-total-outage",
    effectFields: [],
    fixedEffect: { arrivals: 0 },
  },
  soft_launch: {
    type: "soft_launch",
    label: "Soft launch",
    cssVar: "--anomaly-outage",
    effectFields: [
      { key: "arrivals", label: "arrivals ×", default: 0.05, min: 0, max: 1 },
    ],
  },
  external_shock: {
    type: "external_shock",
    label: "External shock",
    cssVar: "--anomaly-outage",
    effectFields: [
      { key: "arrivals", label: "arrivals ×", default: 0.3, min: 0, max: 20 },
    ],
  },
  viral_event: {
    type: "viral_event",
    label: "Viral event",
    cssVar: "--anomaly-marketing-campaign",
    effectFields: [
      { key: "arrivals", label: "arrivals ×", default: 5, min: 0.1, max: 100 },
    ],
  },
  feature_regression: {
    type: "feature_regression",
    label: "Feature regression",
    cssVar: "--anomaly-outage",
    effectFields: [
      { key: "arrivals", label: "arrivals ×", default: 0.3, min: 0, max: 1 },
    ],
  },
};

export function anomalyTypeColor(type: string): string {
  const spec = ANOMALY_SPEC[type];
  return spec ? `hsl(var(${spec.cssVar}))` : "hsl(var(--muted-foreground))";
}

export function defaultAnomaly(
  type: string,
  startDate: string,
  endDate: string,
): SimEvent {
  const spec = ANOMALY_SPEC[type] ?? ANOMALY_SPEC.marketing_campaign;
  const effect: Record<string, number> = {};
  for (const f of spec.effectFields) effect[f.key] = f.default;
  if (spec.fixedEffect) Object.assign(effect, spec.fixedEffect);
  return {
    type,
    name: `${type}_${startDate}`,
    start_date: startDate,
    end_date: endDate,
    effect,
  };
}
