import { useMemo, useRef, useState, useEffect, useCallback } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceArea,
  CartesianGrid,
} from "recharts";
import {
  CardLoadingBar,
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@stratif-io/design-system";
import { indexAt } from "@stratif-io/design-system/lib/geometry";
import { formatNum } from "@/lib/format";
import type { SimEvent } from "@/types/simulation";
import { AnomalyChartOverlay } from "@/features/anomalies/AnomalyChartOverlay";
import { MathFormula } from "@/lib/math/MathFormula";
import { isLong, weeklyMean } from "./weekly";

export interface KpiBand {
  start: number;
  end: number;
  color: string;
  alpha?: number;
}

// Must match the LineChart margin and XAxis height below.
const CM = { top: 4, right: 4, left: 4, bottom: 4 } as const;
const X_AXIS_H = 20;
const Y_AXIS_W = 48; // matches width prop on YAxis when ghost lines are shown

export interface GhostLine {
  key: string;
  label: string;
  values: (number | null)[];
  color: string;
}

interface Props {
  title: string;
  values: (number | null)[];
  headline?: string;
  color?: string;
  bands?: KpiBand[];
  ghostLines?: GhostLine[];
  anomalies?: SimEvent[];
  windowDays?: number;
  onAnomalyChange?: (index: number, next: SimEvent) => void;
  onAnomalySelect?: (index: number, x: number, y: number) => void;
  startDate?: Date;
  endDate?: Date;
  valueSuffix?: string;
  chartHeight?: string;
  formulaLatex?: string;
  formulaWhere?: string;
  formulaExplanation?: string;
  /** Controlled focused line key — when provided, overrides internal state */
  focusedLineKey?: string | null;
  onFocusedLineKeyChange?: (key: string | null) => void;
  isLoading?: boolean;
  /** Show a resizable brush range selector below the x-axis */
  showBrush?: boolean;
  onBrushChange?: (range: [number, number] | null) => void;
}

/** The closer a line is to the result, the longer its dashes. */
const dashOf = (index: number) => `${3 * (index + 1)} 3`;

const fmtMonth = (d: Date) =>
  new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(
    d,
  );

const fmtDay = (d: Date) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);

function dateFor(
  idx: number,
  startDate?: Date,
  endDate?: Date,
  total?: number,
): Date | null {
  if (!startDate || !endDate || !total || total < 2) return null;
  const rel = idx / (total - 1);
  const ms =
    startDate.getTime() + rel * (endDate.getTime() - startDate.getTime());
  return new Date(ms);
}

export function KpiChart({
  title,
  values,
  headline,
  color = "hsl(var(--data))",
  bands,
  ghostLines,
  anomalies,
  windowDays,
  onAnomalyChange,
  onAnomalySelect,
  startDate,
  endDate,
  valueSuffix = "",
  chartHeight = "h-32",
  formulaLatex = "",
  formulaWhere = "",
  formulaExplanation = "",
  focusedLineKey,
  onFocusedLineKeyChange,
  isLoading = false,
  showBrush = false,
  onBrushChange,
}: Props) {
  const [internalFocusedKey, setInternalFocusedKey] = useState<string | null>(
    null,
  );
  const focusedKey =
    focusedLineKey !== undefined ? focusedLineKey : internalFocusedKey;
  const toggleFocus = useCallback(
    (key: string) => {
      if (onFocusedLineKeyChange) {
        onFocusedLineKeyChange(focusedKey === key ? null : key);
      } else {
        setInternalFocusedKey((prev) => (prev === key ? null : key));
      }
    },
    [focusedKey, onFocusedLineKeyChange],
  );

  // Track chart container pixel size — must be declared before brush callbacks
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

  const hasYAxis = !!ghostLines && ghostLines.length > 0;
  const yAxisW = hasYAxis ? Y_AXIS_W : 0;

  const [internalBrushRange, setInternalBrushRange] = useState<
    [number, number] | null
  >(null);
  const [dragState, setDragState] = useState<{
    startPx: number;
    currentPx: number;
  } | null>(null);

  // Slice values to the brush selection for the chart display
  const displayValues = useMemo(() => {
    if (!showBrush || !internalBrushRange) return values;
    return values.slice(internalBrushRange[0], internalBrushRange[1] + 1);
  }, [values, showBrush, internalBrushRange]);

  const commitRange = useCallback(
    (range: [number, number] | null) => {
      setInternalBrushRange(range);
      onBrushChange?.(range);
    },
    [onBrushChange],
  );

  const resetZoom = useCallback(() => {
    commitRange(null);
  }, [commitRange]);

  // Convert a pixel x (relative to containerRef) to a full-data index
  const pxToFullIndex = useCallback(
    (px: number) => {
      const plot = {
        left: CM.left + yAxisW,
        width: containerSize.w - CM.left - CM.right - yAxisW,
        count: displayValues.length,
      };
      const dispIdx = indexAt(plot, px);
      const offset = internalBrushRange ? internalBrushRange[0] : 0;
      return offset + dispIdx;
    },
    [yAxisW, containerSize.w, displayValues.length, internalBrushRange],
  );

  const handleChartPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!showBrush) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const plotLeft = CM.left + yAxisW;
      const plotRight = containerSize.w - CM.right;
      if (px < plotLeft || px > plotRight) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragState({ startPx: px, currentPx: px });
    },
    [showBrush, yAxisW, containerSize.w],
  );

  const handleChartPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragState || !showBrush) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const plotLeft = CM.left + yAxisW;
      const plotRight = containerSize.w - CM.right;
      const px = Math.max(plotLeft, Math.min(plotRight, e.clientX - rect.left));
      setDragState((prev) => (prev ? { ...prev, currentPx: px } : null));
    },
    [dragState, showBrush, yAxisW, containerSize.w],
  );

  const handleChartPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragState || !showBrush) return;
      e.currentTarget.releasePointerCapture(e.pointerId);
      const rect = e.currentTarget.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const DRAG_THRESHOLD = 8;
      if (Math.abs(px - dragState.startPx) >= DRAG_THRESHOLD) {
        const a = pxToFullIndex(Math.min(dragState.startPx, px));
        const b = pxToFullIndex(Math.max(dragState.startPx, px));
        if (a !== b) commitRange([a, b]);
      }
      setDragState(null);
    },
    [dragState, showBrush, pxToFullIndex, commitRange],
  );

  // Adjust dates for the sliced window so x-axis labels are accurate
  const displayStartDate = useMemo(() => {
    if (!showBrush || !internalBrushRange || !startDate || !endDate)
      return startDate;
    return (
      dateFor(internalBrushRange[0], startDate, endDate, values.length) ??
      startDate
    );
  }, [showBrush, internalBrushRange, startDate, endDate, values.length]);

  const displayEndDate = useMemo(() => {
    if (!showBrush || !internalBrushRange || !startDate || !endDate)
      return endDate;
    return (
      dateFor(internalBrushRange[1], startDate, endDate, values.length) ??
      endDate
    );
  }, [showBrush, internalBrushRange, startDate, endDate, values.length]);

  const isWeekly = isLong(displayValues.length);
  const drawnValues = useMemo(
    () => (isWeekly ? weeklyMean(displayValues) : displayValues),
    [isWeekly, displayValues],
  );
  const firstDay = internalBrushRange?.[0] ?? 0;
  const drawnGhosts = useMemo(
    () =>
      ghostLines?.map((g) => {
        const visible = g.values.slice(
          firstDay,
          firstDay + displayValues.length,
        );
        return { ...g, values: isWeekly ? weeklyMean(visible) : visible };
      }) ?? [],
    [isWeekly, ghostLines, firstDay, displayValues.length],
  );

  const mainMax = useMemo(
    () => Math.max(...drawnValues.filter((v): v is number => v !== null), 1),
    [drawnValues],
  );

  // Per-ghost max, used for normalization and Y-axis remapping
  const ghostMaxMap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const g of drawnGhosts) {
      m[g.key] = Math.max(
        ...g.values.filter((x): x is number => x !== null),
        1,
      );
    }
    return m;
  }, [drawnGhosts]);

  const data = useMemo(() => {
    return drawnValues.map((v, i) => {
      const row: Record<string, number | undefined> = {
        idx: i,
        value: v ?? undefined,
      };
      for (const g of drawnGhosts) {
        const gMax = ghostMaxMap[g.key] ?? 1;
        const raw = g.values[i];
        const normalized =
          raw !== null && raw !== undefined
            ? (raw / gMax) * mainMax
            : undefined;
        row[g.key] = normalized;
        row[`${g.key}_raw`] =
          raw !== null && raw !== undefined ? raw : undefined;
      }
      return row;
    });
  }, [drawnValues, drawnGhosts, mainMax, ghostMaxMap]);

  // Y-axis tick formatter: when a ghost is focused, remap normalized→raw scale
  const yTickFormatter = useMemo(() => {
    if (!focusedKey || focusedKey === "__main__" || !ghostMaxMap[focusedKey]) {
      return (v: number) => formatNum(Math.round(v));
    }
    const gMax = ghostMaxMap[focusedKey];
    return (v: number) => formatNum(Math.round((v / mainMax) * gMax));
  }, [focusedKey, ghostMaxMap, mainMax]);

  const ticks = useMemo(() => {
    if (displayValues.length === 0) return [];
    const n = Math.min(6, displayValues.length);
    return Array.from({ length: n }, (_, i) =>
      Math.round((i / (n - 1)) * (displayValues.length - 1)),
    );
  }, [displayValues.length]);

  const showOverlay =
    !!anomalies?.length &&
    !!windowDays &&
    containerSize.w > 0 &&
    containerSize.h > 0;

  const overlayOffset = {
    left: CM.left + yAxisW,
    top: CM.top,
    width: containerSize.w - CM.left - CM.right - yAxisW,
    height: containerSize.h - CM.top - CM.bottom - X_AXIS_H,
  };

  // When zoomed, the overlay must use the visible day span + adjusted start date
  const visibleWindowDays = useMemo(() => {
    if (!showBrush || !internalBrushRange || !windowDays) return windowDays;
    return internalBrushRange[1] - internalBrushRange[0] + 1;
  }, [showBrush, internalBrushRange, windowDays]);

  return (
    <div className="flex flex-col gap-2 overflow-hidden relative">
      <CardLoadingBar loading={isLoading} />
      <div className="flex items-baseline justify-between">
        <div className="flex items-baseline gap-1.5">
          <span
            className="inline-block size-2.5 rounded-[3px]"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          <span className="text-sm font-semibold">{title}</span>
          {formulaExplanation && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  aria-label="info"
                  className="text-faint hover:text-foreground transition-colors leading-none"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 12 12"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle cx="6" cy="6" r="5.5" stroke="currentColor" />
                    <path
                      d="M6 5.5v3M6 3.5v.5"
                      stroke="currentColor"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </PopoverTrigger>
              <PopoverContent
                className="w-80 p-4 flex flex-col gap-3"
                side="top"
                align="start"
              >
                <p className="text-sm font-semibold">{title}</p>
                {formulaLatex && (
                  <MathFormula
                    latex={formulaLatex}
                    display
                    className="overflow-x-auto"
                  />
                )}
                {formulaWhere && (
                  <p className="text-xs text-muted-foreground">
                    {formulaWhere}
                  </p>
                )}
                {formulaExplanation && (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {formulaExplanation}
                  </p>
                )}
              </PopoverContent>
            </Popover>
          )}
        </div>
        {(headline || isWeekly) && (
          <span className="text-xs text-muted-foreground">
            {headline ?? "7-day average. Drag across the chart to see each day"}
          </span>
        )}
      </div>

      {/* position:relative wrapper so the overlay can be positioned absolutely */}
      <div
        ref={containerRef}
        className={`${chartHeight} w-full relative transition-opacity duration-300 ${isLoading ? "opacity-40" : ""}${showBrush ? " cursor-crosshair" : ""}`}
        onPointerDown={handleChartPointerDown}
        onPointerMove={handleChartPointerMove}
        onPointerUp={handleChartPointerUp}
        onPointerCancel={() => setDragState(null)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={CM} syncId="preview">
            <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
            {bands?.map((b) => (
              <ReferenceArea
                key={`${b.start}-${b.end}-${b.color}`}
                x1={b.start}
                x2={b.end}
                fill={b.color}
                fillOpacity={b.alpha ?? 0.18}
                stroke="none"
                data-testid="kpi-band"
              />
            ))}
            <XAxis
              dataKey="idx"
              type="number"
              domain={[0, Math.max(0, displayValues.length - 1)]}
              ticks={ticks}
              tickFormatter={(idx: number) => {
                const d = dateFor(
                  idx,
                  displayStartDate,
                  displayEndDate,
                  displayValues.length,
                );
                return d ? (isWeekly ? fmtMonth(d) : fmtDay(d)) : "";
              }}
              tick={{ fontSize: 12, fill: "hsl(var(--faint))" }}
              axisLine={false}
              tickLine={false}
              height={X_AXIS_H}
            />
            {ghostLines && ghostLines.length > 0 ? (
              <YAxis
                domain={[0, mainMax]}
                tickFormatter={yTickFormatter}
                tick={{ fontSize: 12, fill: "hsl(var(--faint))" }}
                axisLine={false}
                tickLine={false}
                width={48}
                tickCount={4}
              />
            ) : (
              <YAxis hide />
            )}
            <Tooltip<number, string>
              cursor={{ stroke: "hsl(var(--mark))" }}
              separator=": "
              itemSorter={(item) => (item.dataKey === "value" ? 0 : 1)}
              contentStyle={{
                fontSize: 12,
                padding: "8px 12px",
                borderRadius: 9,
                background: "hsl(var(--popover))",
                border: 0,
                boxShadow: "var(--lift)",
              }}
              itemStyle={{
                color: "hsl(var(--popover-foreground))",
                padding: 0,
              }}
              labelFormatter={(idx: number) => {
                const d = dateFor(
                  idx,
                  displayStartDate,
                  displayEndDate,
                  displayValues.length,
                );
                return d ? fmtDay(d) : `day ${idx}`;
              }}
              formatter={(v: number, _name: string, item) => {
                const dk = String(item.dataKey ?? "");
                const ghost = ghostLines?.find((g) => g.key === dk);
                if (ghost) {
                  const raw = (
                    item.payload as Record<string, number | undefined>
                  )[`${dk}_raw`];
                  return [`${formatNum(raw ?? v)}`, ghost.label];
                }
                return [`${formatNum(v)}${valueSuffix}`, title];
              }}
            />
            {ghostLines?.map((g, i) => {
              const isFocused = focusedKey === g.key;
              const isDimmed = focusedKey !== null && !isFocused;
              return (
                <Line
                  key={g.key}
                  type="monotone"
                  dataKey={g.key}
                  stroke={g.color}
                  strokeWidth={isFocused ? 2 : 1.5}
                  strokeDasharray={isFocused ? "none" : dashOf(i)}
                  strokeOpacity={isDimmed ? 0.15 : 1}
                  dot={false}
                  isAnimationActive={false}
                  legendType="none"
                  name={g.label}
                />
              );
            })}
            <Line
              type="monotone"
              dataKey="value"
              stroke={color}
              strokeWidth={2}
              strokeOpacity={
                focusedKey !== null && focusedKey !== "__main__" ? 0.15 : 1
              }
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>

        {/* Drag-selection highlight — z-index above Recharts SVG */}
        {dragState &&
          Math.abs(dragState.currentPx - dragState.startPx) >= 3 && (
            <div
              className="absolute pointer-events-none"
              style={{
                zIndex: 10,
                top: CM.top,
                bottom: CM.bottom + X_AXIS_H,
                left: Math.min(dragState.startPx, dragState.currentPx),
                width: Math.abs(dragState.currentPx - dragState.startPx),
                background: `color-mix(in srgb, ${color} 18%, transparent)`,
                borderLeft: `1px solid ${color}`,
                borderRight: `1px solid ${color}`,
              }}
            />
          )}

        {/* Direct SVG overlay — sits on top of the chart, not inside Recharts */}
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
            <g style={{ pointerEvents: "all" }}>
              <AnomalyChartOverlay
                offset={overlayOffset}
                anomalies={anomalies!}
                windowDays={visibleWindowDays ?? windowDays!}
                windowStart={startDate}
                dayOffset={firstDay}
                onAnomalyChange={onAnomalyChange ?? (() => {})}
                onSelect={onAnomalySelect}
                readOnly={!onAnomalyChange}
                getValueAtDay={(day) => drawnValues[day - firstDay] ?? null}
                valueSuffix={valueSuffix}
              />
            </g>
          </svg>
        )}
      </div>

      {showBrush && internalBrushRange && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={resetZoom}
            className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-md hover:bg-muted"
          >
            Reset zoom
          </button>
        </div>
      )}

      {ghostLines && ghostLines.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          <button
            type="button"
            onClick={() => toggleFocus("__main__")}
            className={`flex items-center gap-1.5 transition-opacity ${focusedKey !== null && focusedKey !== "__main__" ? "opacity-30" : "opacity-100"}`}
          >
            <span
              className="inline-block w-6 h-0.5"
              style={{ backgroundColor: color }}
            />
            <span className="text-xs text-muted-foreground">
              {title || "value"}
            </span>
          </button>
          {ghostLines.map((g, i) => {
            const isFocused = focusedKey === g.key;
            const isDimmed =
              focusedKey !== null && !isFocused && focusedKey !== "__main__";
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => toggleFocus(g.key)}
                className={`flex items-center gap-1.5 transition-opacity ${isDimmed ? "opacity-30" : "opacity-100"}`}
              >
                <svg width="24" height="5" aria-hidden>
                  <line
                    x1="0"
                    y1="2.5"
                    x2="24"
                    y2="2.5"
                    stroke={g.color}
                    strokeWidth="2"
                    strokeDasharray={isFocused ? "none" : dashOf(i)}
                  />
                </svg>
                <span
                  className={`text-xs ${isFocused ? "text-foreground font-medium" : "text-muted-foreground"}`}
                >
                  {g.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {formulaLatex && (
        <div className="flex flex-col gap-0.5 mt-1">
          <MathFormula
            latex={formulaLatex}
            className="text-xs text-muted-foreground overflow-x-auto"
          />
          {formulaWhere && (
            <p
              data-testid="kpi-formula-where"
              className="text-xs text-faint leading-tight"
            >
              {formulaWhere}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
