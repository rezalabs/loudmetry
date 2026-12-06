'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { TARGET_LABELS, TARGET_LINES } from '@/lib/broadcast-targets';
import { formatDuration, formatLevel } from '@/lib/format';

// The chart is drawn in a fixed coordinate space and stretched to the paper's
// size; strokes use non-scaling-stroke so they stay crisp at any width.
const VIEW_W = 1000;
const VIEW_H = 360;
const SCALE_MIN = -36;
const SCALE_MAX = -6;
const GRID_STEP_LU = 2;
const GRID_MAJOR_LU = 10;
const GRID_COLUMNS = 20;
const GRID_MAJOR_EVERY = 5;
const AXIS_LABELS = [-10, -20, -30];
const MAX_POINTS = 800;
const PLOT_DURATION_MS = 1600;
const PEN_PARK_X = 0.04;

/** Short-term loudness over time, as returned by LUFSAnalyzer. */
export interface LoudnessSeries {
  values: number[];
  /** Seconds between consecutive values. */
  step: number;
  /** Seconds of audio each value measures. */
  window: number;
  /** Length of the file in seconds. */
  duration: number;
}

interface PlotPoint {
  x: number;
  y: number;
  time: number;
  value: number;
}

export type ChartMode = 'idle' | 'analyzing' | 'results';

interface LoudnessChartProps {
  mode: ChartMode;
  /** Analysis progress, 0 to 100. */
  progress: number;
  isDragOver: boolean;
  series: LoudnessSeries | null;
  integrated: number | null;
  /** Rendered over the paper, such as the drop prompt. */
  children?: ReactNode;
}

function toY(value: number): number {
  const clamped = Math.min(Math.max(value, SCALE_MIN), SCALE_MAX);
  return ((SCALE_MAX - clamped) / (SCALE_MAX - SCALE_MIN)) * VIEW_H;
}

function percent(part: number, whole: number): string {
  return `${(part / whole) * 100}%`;
}

/**
 * Thins the series to at most MAX_POINTS by keeping the loudest value of each
 * bucket, so short peaks survive. Each value is placed at the end of its
 * window, which is when a meter would show it.
 */
function buildPoints(series: LoudnessSeries): PlotPoint[] {
  const { values, step, window, duration } = series;
  if (values.length === 0 || duration <= 0) return [];

  const bucket = Math.ceil(values.length / MAX_POINTS);
  const points: PlotPoint[] = [];
  for (let start = 0; start < values.length; start += bucket) {
    const end = Math.min(start + bucket, values.length);
    let loudest = -Infinity;
    for (let i = start; i < end; i++) loudest = Math.max(loudest, values[i]);
    const time = Math.min((end - 1) * step + window, duration);
    points.push({ x: (time / duration) * VIEW_W, y: toY(loudest), time, value: loudest });
  }
  return points;
}

/** Index of the first point at or right of `x`, or points.length. Points are sorted by x. */
function lowerBound(points: PlotPoint[], x: number): number {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].x < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Index of the point whose x is closest to `x`. */
function nearestIndex(points: PlotPoint[], x: number): number {
  const i = lowerBound(points, x);
  if (i === 0) return 0;
  if (i === points.length) return points.length - 1;
  return x - points[i - 1].x <= points[i].x - x ? i - 1 : i;
}

/** Height of the trace at `x`, interpolated between neighboring points. */
function traceYAt(points: PlotPoint[], x: number): number {
  const i = lowerBound(points, x);
  if (i === 0) return points[0].y;
  if (i === points.length) return points[points.length - 1].y;
  const a = points[i - 1];
  const b = points[i];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );
}

/** Plays the pen across the trace once per new set of points. Returns 0 to 1. */
function usePlotProgress(points: PlotPoint[], reducedMotion: boolean): number {
  // Progress is stored with the points it belongs to, so a new trace starts at
  // 0 on its first render instead of flashing the previous trace's final state.
  const [state, setState] = useState<{ points: PlotPoint[] | null; t: number }>({
    points: null,
    t: 0,
  });

  useEffect(() => {
    if (points.length === 0 || reducedMotion) return;
    let frame = 0;
    let startTime: number | null = null;
    const tick = (now: number) => {
      startTime ??= now;
      const t = Math.min((now - startTime) / PLOT_DURATION_MS, 1);
      setState({ points, t });
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [points, reducedMotion]);

  if (points.length === 0 || reducedMotion) return 1;
  return state.points === points ? state.t : 0;
}

export function LoudnessChart({
  mode,
  progress,
  isDragOver,
  series,
  integrated,
  children,
}: LoudnessChartProps) {
  const points = useMemo(
    () => (mode === 'results' && series ? buildPoints(series) : []),
    [mode, series],
  );
  const reducedMotion = usePrefersReducedMotion();
  const plotProgress = usePlotProgress(points, reducedMotion);
  const isPlotted = mode === 'results' && plotProgress >= 1;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement | null>(null);

  const tracePath = useMemo(
    () => (points.length > 0 ? `M ${points.map((p) => `${p.x},${p.y}`).join(' L ')}` : ''),
    [points],
  );

  // Pen position in chart coordinates. At rest it is parked just inside the
  // left edge so its leaning body stays over the paper.
  let penX = VIEW_W * PEN_PARK_X;
  let penY = VIEW_H;
  if (mode === 'analyzing') {
    const fraction = Math.min(Math.max(progress, 0), 100) / 100;
    penX = VIEW_W * (PEN_PARK_X + (1 - PEN_PARK_X) * fraction);
  } else if (mode === 'results' && points.length > 0) {
    const first = points[0].x;
    penX = first + (points[points.length - 1].x - first) * plotProgress;
    penY = traceYAt(points, penX);
  } else if (mode === 'results') {
    penX = VIEW_W;
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPlotted || points.length === 0 || !plotRef.current) return;
    const rect = plotRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VIEW_W;
    setHoverIndex(nearestIndex(points, x));
  };

  const hovered = hoverIndex !== null && isPlotted ? points[hoverIndex] : undefined;
  const hasIntegrated = integrated !== null && Number.isFinite(integrated);

  const summary =
    points.length > 0
      ? `Short-term loudness over time, from ${formatLevel(
          Math.min(...points.map((p) => p.value)),
          1,
        )} to ${formatLevel(Math.max(...points.map((p) => p.value)), 1)} LUFS.`
      : 'Loudness chart with platform target lines.';

  return (
    <figure className={isDragOver ? 'is-drag-over' : undefined}>
      <div className="chart-legend" aria-hidden="true">
        <span className="legend-item">
          <LegendSwatch className="legend-target" />
          Targets
        </span>
        {mode === 'results' && (
          <>
            <span className="legend-item">
              <LegendSwatch className="legend-trace" />
              Short-term loudness
            </span>
            {hasIntegrated && (
              <span className="legend-item">
                <LegendSwatch className="legend-integrated" />
                Integrated
              </span>
            )}
          </>
        )}
      </div>
      <div className="chart-body">
        <div
          ref={plotRef}
          className="chart-plot"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIndex(null)}
          role={mode === 'analyzing' ? 'progressbar' : undefined}
          aria-label={mode === 'analyzing' ? 'Measuring' : undefined}
          aria-valuemin={mode === 'analyzing' ? 0 : undefined}
          aria-valuemax={mode === 'analyzing' ? 100 : undefined}
          aria-valuenow={mode === 'analyzing' ? Math.round(progress) : undefined}
        >
          <svg
            className="chart-svg"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={summary}
          >
            <defs>
              <clipPath id="chart-plot-clip">
                <rect x="0" y="-10" width={penX} height={VIEW_H + 20} />
              </clipPath>
            </defs>

            <g className="chart-grid">
              {Array.from({ length: (SCALE_MAX - SCALE_MIN) / GRID_STEP_LU + 1 }, (_, i) => {
                const value = SCALE_MIN + i * GRID_STEP_LU;
                return (
                  <line
                    key={`h${value}`}
                    className={value % GRID_MAJOR_LU === 0 ? 'is-major' : undefined}
                    x1="0"
                    x2={VIEW_W}
                    y1={toY(value)}
                    y2={toY(value)}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
              {Array.from({ length: GRID_COLUMNS + 1 }, (_, i) => (
                <line
                  key={`v${i}`}
                  className={i % GRID_MAJOR_EVERY === 0 ? 'is-major' : undefined}
                  x1={(i / GRID_COLUMNS) * VIEW_W}
                  x2={(i / GRID_COLUMNS) * VIEW_W}
                  y1="0"
                  y2={VIEW_H}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>

            <g className="chart-targets">
              {TARGET_LINES.map((value) => (
                <line
                  key={value}
                  x1="0"
                  x2={VIEW_W}
                  y1={toY(value)}
                  y2={toY(value)}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>

            {mode === 'analyzing' && (
              <line
                className="chart-carriage"
                x1="0"
                x2={penX}
                y1={VIEW_H - 1}
                y2={VIEW_H - 1}
                vectorEffect="non-scaling-stroke"
              />
            )}

            {tracePath && (
              <path
                className="chart-trace"
                d={tracePath}
                clipPath="url(#chart-plot-clip)"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {isPlotted && hasIntegrated && (
              <line
                className="chart-integrated"
                x1="0"
                x2={VIEW_W}
                y1={toY(integrated)}
                y2={toY(integrated)}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {/* The scale only matters once there is something on the paper. */}
          {mode !== 'idle' &&
            AXIS_LABELS.map((value, i) => (
              <span
                key={value}
                className="chart-axis-label"
                style={{ top: percent(toY(value), VIEW_H) }}
                aria-hidden="true"
              >
                {formatLevel(value, 0)}
                {i === 0 && ' LUFS'}
              </span>
            ))}

          {hovered && (
            <>
              <span
                className="chart-hairline"
                style={{ left: percent(hovered.x, VIEW_W) }}
                aria-hidden="true"
              />
              <span
                className="chart-hover-dot"
                style={{ left: percent(hovered.x, VIEW_W), top: percent(hovered.y, VIEW_H) }}
                aria-hidden="true"
              />
              <span
                className={`chart-tooltip${hovered.x > VIEW_W * 0.7 ? ' is-flipped' : ''}`}
                style={{ left: percent(hovered.x, VIEW_W) }}
                aria-hidden="true"
              >
                <strong>{formatDuration(hovered.time)}</strong>
                {formatLevel(hovered.value, 1)} LUFS
              </span>
            </>
          )}

          <span
            className={`pen${mode === 'results' && !isPlotted ? ' is-plotting' : ''}`}
            style={{ left: percent(penX, VIEW_W), top: percent(penY, VIEW_H) }}
            aria-hidden="true"
          >
            <RecorderPen />
          </span>

          {children}
        </div>

        <div className="chart-margin" aria-hidden="true">
          {TARGET_LABELS.map((label) => (
            <span
              key={label.value}
              className="chart-target-label"
              style={{ top: percent(toY(label.value), VIEW_H) }}
            >
              <span className="chart-target-text">{label.text}</span>
              <span className="chart-target-short">{label.shortText}</span>
            </span>
          ))}
        </div>
      </div>

      {mode === 'results' && series && (
        <div className="chart-time" aria-hidden="true">
          <span>0:00</span>
          <span>{formatDuration(series.duration / 2)}</span>
          <span>{formatDuration(series.duration)}</span>
        </div>
      )}
    </figure>
  );
}

function LegendSwatch({ className }: { className: string }) {
  return (
    <svg className={`legend-swatch ${className}`} viewBox="0 0 20 8" width="20" height="8">
      <line x1="0" y1="4" x2="20" y2="4" />
    </svg>
  );
}

/** A chart recorder pen. Its nib sits at the element's origin. */
function RecorderPen() {
  return (
    <svg className="pen-svg" viewBox="0 0 40 72" width="40" height="72">
      <g className="pen-body">
        <rect className="pen-ink" x="13" y="4" width="14" height="12" rx="3" />
        <rect className="pen-ink" x="14" y="16" width="12" height="34" rx="2" />
        <rect className="pen-shine" x="16.5" y="20" width="2" height="24" rx="1" />
        <rect className="pen-metal" x="12" y="38" width="16" height="4" rx="1" />
        <path className="pen-metal" d="M14 50 L26 50 L21.5 66 L18.5 66 Z" />
        <path className="pen-tip" d="M18.5 66 L21.5 66 L20 72 Z" />
      </g>
    </svg>
  );
}
