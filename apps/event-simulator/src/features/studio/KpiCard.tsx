import { useMemo, useRef, useState, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { LineChart, Line, ResponsiveContainer, Tooltip } from "recharts";
import { CardLoadingBar } from "@stratif-io/design-system";
import { cn } from "@/lib/cn";
import { formatNum } from "@/lib/format";
import type { SimEvent } from "@/types/simulation";
import { AnomalyChartOverlay } from "@/features/anomalies/AnomalyChartOverlay";
import { isLong, weeklyMean } from "@/features/preview/weekly";

export interface Band {
  start: number;
  end: number;
  color: string;
  index: number;
}

const CM = { top: 2, right: 2, left: 2, bottom: 2 } as const;

interface Props {
  title: string;
  values: (number | null)[];
  headline: string;
  color: string;
  expanded: boolean;
  onExpand: () => void;
  anomalies?: SimEvent[];
  windowDays?: number;
  onAnomalyChange?: (index: number, next: SimEvent) => void;
  onAnomalySelect?: (index: number, x: number, y: number) => void;
  valueSuffix?: string;
  className?: string;
  isLoading?: boolean;
  startDate?: Date;
  endDate?: Date;
  zoomRange?: [number, number] | null;
}

const fmtTooltipDate = (d: Date) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);

export function KpiCard({
  title,
  values,
  headline,
  color,
  expanded,
  onExpand,
  anomalies,
  windowDays,
  onAnomalyChange,
  onAnomalySelect,
  valueSuffix = "",
  className,
  isLoading = false,
  startDate,
  endDate,
  zoomRange,
}: Props) {
  const days = useMemo(
    () => (zoomRange ? values.slice(zoomRange[0], zoomRange[1] + 1) : values),
    [values, zoomRange],
  );
  const firstDay = zoomRange?.[0] ?? 0;
  const isWeekly = isLong(days.length);
  const data = useMemo(
    () =>
      (isWeekly ? weeklyMean(days) : days).map((v, i) => ({
        i,
        v: v ?? undefined,
      })),
    [isWeekly, days],
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setContainerSize({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const showOverlay =
    !!anomalies?.length &&
    !!windowDays &&
    containerSize.w > 0 &&
    containerSize.h > 0;

  const overlayOffset = {
    left: CM.left,
    top: CM.top,
    width: containerSize.w - CM.left - CM.right,
    height: containerSize.h - CM.top - CM.bottom,
  };

  return (
    <button
      aria-label={title}
      aria-expanded={expanded}
      onClick={onExpand}
      className={cn(
        "flex flex-col gap-0.5 p-4 rounded-lg border bg-card text-left cursor-pointer transition-colors w-full overflow-hidden relative",
        expanded ? "border-foreground" : "border-border hover:border-mark",
        className,
      )}
    >
      <CardLoadingBar loading={isLoading} />
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-foreground">{title}</span>
        <ChevronDown
          aria-hidden="true"
          size={14}
          className={cn(
            "text-faint transition-transform duration-150",
            expanded && "rotate-180",
          )}
        />
      </div>
      <span className="text-xs text-muted-foreground">{headline}</span>
      <div
        ref={containerRef}
        className={cn(
          "h-20 w-full mt-2 relative transition-opacity duration-300",
          isLoading && "opacity-40",
        )}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={CM}>
            <Tooltip
              cursor={{ stroke: "hsl(var(--mark))" }}
              separator=": "
              contentStyle={{
                fontSize: 12,
                padding: "6px 10px",
                borderRadius: 9,
                background: "hsl(var(--popover))",
                border: 0,
                boxShadow: "var(--lift)",
              }}
              itemStyle={{
                color: "hsl(var(--popover-foreground))",
                padding: 0,
              }}
              formatter={(v: number) => [
                `${formatNum(v)}${valueSuffix}`,
                title,
              ]}
              labelFormatter={(i: number) => {
                if (!startDate || !endDate || values.length < 2) return "";
                const rel = (firstDay + i) / (values.length - 1);
                const ms =
                  startDate.getTime() +
                  rel * (endDate.getTime() - startDate.getTime());
                const date = fmtTooltipDate(new Date(ms));
                return isWeekly ? `${date}, 7-day average` : date;
              }}
            />
            <Line
              type="monotone"
              dataKey="v"
              stroke={color}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>

        {showOverlay && (
          <svg
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              pointerEvents: "none",
            }}
            width={containerSize.w}
            height={containerSize.h}
          >
            <g style={{ pointerEvents: onAnomalyChange ? "all" : "none" }}>
              <AnomalyChartOverlay
                offset={overlayOffset}
                anomalies={anomalies!}
                windowDays={zoomRange ? days.length : windowDays!}
                windowStart={startDate}
                dayOffset={firstDay}
                onAnomalyChange={onAnomalyChange ?? (() => {})}
                onSelect={onAnomalySelect}
                readOnly={!onAnomalyChange}
              />
            </g>
          </svg>
        )}
      </div>
    </button>
  );
}
