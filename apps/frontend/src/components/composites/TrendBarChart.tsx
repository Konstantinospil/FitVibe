import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@fitvibe/ui";

export interface TrendBarDatum {
  key: string;
  /** Short axis label, e.g. "3 Nov". */
  label: string;
  /** Full label for the tooltip and the table, e.g. "Mon 3 Nov 2026". */
  detail: string;
  value: number;
}

export interface TrendBarChartProps {
  data: readonly TrendBarDatum[];
  /** What the chart shows, e.g. "Workouts per day"; names the figure and the table. */
  caption: string;
  dateHeading: string;
  valueHeading: string;
  formatValue: (value: number) => string;
  showTableLabel: string;
  hideTableLabel: string;
}

/*
 * Drawing space in CSS pixels: the drawing takes its container's width (measured)
 * and a fixed height, so bars keep their corners and height on every screen.
 * Bars sit on the baseline with rounded tops and a gap between them; labels are
 * HTML around the drawing.
 */
const GEOMETRY = {
  /** Width drawn before the container is measured (and during server rendering). */
  width: 640,
  height: 180,
  barGap: 2,
  barRadius: 4,
  maxBarWidth: 48,
} as const;

/** A column's middle, as a fraction of its width; the tooltip sits there. */
const COLUMN_MIDDLE = 0.5;
const PERCENT = 100;
const half = (value: number) => value * COLUMN_MIDDLE;

/** Rounded top corners only; the bar's foot stays square on the baseline. */
function barPath(x: number, width: number, height: number): string {
  const base = GEOMETRY.height;
  const top = base - height;
  const r = Math.min(GEOMETRY.barRadius, half(width), height);
  return [
    `M ${x} ${base}`,
    `V ${top + r}`,
    `Q ${x} ${top} ${x + r} ${top}`,
    `H ${x + width - r}`,
    `Q ${x + width} ${top} ${x + width} ${top + r}`,
    `V ${base}`,
    "Z",
  ].join(" ");
}

/**
 * A single-series bar chart over time (FR-007 Dashboard). Hovering a column
 * shows its value; the same numbers are always in a table, read by screen
 * readers and shown on request, so nothing depends on seeing the bars.
 */
function TrendBarChart({
  data,
  caption,
  dateHeading,
  valueHeading,
  formatValue,
  showTableLabel,
  hideTableLabel,
}: TrendBarChartProps) {
  const tableId = useId();
  const [hovered, setHovered] = useState<number | null>(null);
  const [tableShown, setTableShown] = useState(false);
  const plotRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>(GEOMETRY.width);

  useEffect(() => {
    const plot = plotRef.current;
    if (!plot || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) {
        setWidth(entry.contentRect.width);
      }
    });
    observer.observe(plot);
    return () => observer.disconnect();
  }, []);

  const max = Math.max(0, ...data.map((datum) => datum.value));
  const slot = data.length > 0 ? width / data.length : width;
  const barWidth = Math.max(1, Math.min(GEOMETRY.maxBarWidth, slot - GEOMETRY.barGap));
  const inset = half(slot - barWidth);
  const hoveredDatum = hovered === null ? null : data[hovered];
  const axisLabels =
    data.length > 1
      ? [data[0], data[Math.floor(half(data.length - 1))], data[data.length - 1]]
      : data;

  return (
    <figure className="trend-chart">
      <figcaption className="trend-chart__caption">
        <span className="typography-card-title">{caption}</span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-expanded={tableShown}
          aria-controls={tableId}
          onClick={() => setTableShown((shown) => !shown)}
        >
          {tableShown ? hideTableLabel : showTableLabel}
        </Button>
      </figcaption>

      {/* architecture-inline: javascript-hover -- Shows the value of one bar, which CSS can't do. */}
      <div ref={plotRef} className="trend-chart__plot" onPointerLeave={() => setHovered(null)}>
        <span className="trend-chart__max text-secondary" aria-hidden="true">
          {formatValue(max)}
        </span>
        <svg
          className="trend-chart__svg"
          viewBox={`0 0 ${width} ${GEOMETRY.height}`}
          height={GEOMETRY.height}
          aria-hidden="true"
          focusable="false"
        >
          <line className="trend-chart__grid" x1={0} x2={width} y1={0} y2={0} />
          <line
            className="trend-chart__baseline"
            x1={0}
            x2={width}
            y1={GEOMETRY.height}
            y2={GEOMETRY.height}
          />
          {data.map((datum, index) => {
            const x = index * slot + inset;
            const height = max > 0 ? (datum.value / max) * GEOMETRY.height : 0;
            return (
              <g key={datum.key}>
                {height > 0 ? (
                  <path
                    className="trend-chart__bar"
                    data-active={hovered === index ? true : undefined}
                    d={barPath(x, barWidth, height)}
                  />
                ) : null}
                {/* The whole column is the hover target, not only the bar. */}
                <rect
                  className="trend-chart__hit"
                  x={index * slot}
                  y={0}
                  width={slot}
                  height={GEOMETRY.height}
                  // architecture-inline: javascript-hover -- Shows the value of one bar, not an effect.
                  onPointerEnter={() => setHovered(index)}
                />
              </g>
            );
          })}
        </svg>
        {hoveredDatum && hovered !== null ? (
          <div
            className="trend-chart__tooltip"
            aria-hidden="true"
            style={{ left: `${((hovered + COLUMN_MIDDLE) / data.length) * PERCENT}%` }}
          >
            <span className="text-secondary">{hoveredDatum.detail}</span>
            <strong>{formatValue(hoveredDatum.value)}</strong>
          </div>
        ) : null}
        <div className="trend-chart__axis text-secondary" aria-hidden="true">
          {axisLabels.map((datum) => (
            <span key={datum.key}>{datum.label}</span>
          ))}
        </div>
      </div>

      <table id={tableId} className={tableShown ? "trend-chart__table" : "sr-only"}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{dateHeading}</th>
            <th scope="col">{valueHeading}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((datum) => (
            <tr key={datum.key}>
              <th scope="row">{datum.detail}</th>
              <td>{formatValue(datum.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export default TrendBarChart;
