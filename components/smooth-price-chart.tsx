"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { buildSmoothPath, normalizeChartPoints, type PriceTick } from "@/lib/chart";
import type { Asset } from "@/lib/types";

type ChartRange = "1M" | "5M" | "ALL";

const VIEWBOX_WIDTH = 900;
const VIEWBOX_HEIGHT = 248;
const CHART_PADDING = 28;
const RANGE_MILLISECONDS: Record<Exclude<ChartRange, "ALL">, number> = {
  "1M": 60_000,
  "5M": 300_000,
};

function priceLabel(asset: Asset, price: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: asset === "BTC" ? 0 : 2,
  }).format(price);
}

function timeLabel(time: number) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(time));
}

export function SmoothPriceChart({
  asset,
  connected,
  spot,
  ticks,
}: {
  asset: Asset;
  connected: boolean;
  spot: number;
  ticks: PriceTick[];
}) {
  const [range, setRange] = useState<ChartRange>("5M");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const visibleTicks = useMemo(() => {
    if (!ticks.length) return spot > 0 ? [{ time: 0, price: spot }, { time: 1, price: spot }] : [];
    if (range === "ALL") return ticks;
    const latestTime = ticks.at(-1)!.time;
    const filtered = ticks.filter((tick) => tick.time >= latestTime - RANGE_MILLISECONDS[range]);
    if (filtered.length > 1) return filtered;
    return ticks.slice(-2);
  }, [range, spot, ticks]);

  const points = useMemo(
    () => normalizeChartPoints(visibleTicks, VIEWBOX_WIDTH, VIEWBOX_HEIGHT, CHART_PADDING),
    [visibleTicks],
  );
  const linePath = useMemo(() => buildSmoothPath(points), [points]);
  const areaPath = points.length
    ? `${linePath} L ${points.at(-1)!.x} ${VIEWBOX_HEIGHT - CHART_PADDING} L ${points[0].x} ${VIEWBOX_HEIGHT - CHART_PADDING} Z`
    : "";
  const firstPrice = visibleTicks[0]?.price ?? spot;
  const lastPrice = visibleTicks.at(-1)?.price ?? spot;
  const change = firstPrice > 0 ? (lastPrice - firstPrice) / firstPrice : 0;
  const high = visibleTicks.length ? Math.max(...visibleTicks.map((tick) => tick.price)) : 0;
  const low = visibleTicks.length ? Math.min(...visibleTicks.map((tick) => tick.price)) : 0;
  const hoveredPoint = hoveredIndex === null ? null : points[hoveredIndex];

  function updateHover(event: MouseEvent<SVGSVGElement>) {
    if (!points.length) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const relativeX = ((event.clientX - bounds.left) / bounds.width) * VIEWBOX_WIDTH;
    let nearest = 0;
    for (let index = 1; index < points.length; index += 1) {
      if (Math.abs(points[index].x - relativeX) < Math.abs(points[nearest].x - relativeX)) nearest = index;
    }
    setHoveredIndex(nearest);
  }

  return (
    <section className="live-chart" aria-label={`${asset} live Coinbase price chart`}>
      <div className="chart-heading">
        <div>
          <p className="eyeline">LIVE COINBASE · {asset} / USD</p>
          <div className="chart-price-row">
            <strong>{spot ? priceLabel(asset, spot) : "Waiting for stream…"}</strong>
            {visibleTicks.length > 1 && (
              <span className={change >= 0 ? "green" : "red"}>{change >= 0 ? "+" : ""}{(change * 100).toFixed(2)}%</span>
            )}
          </div>
        </div>
        <div className="chart-heading-right">
          <span className="chart-live-state"><i className={connected ? "status-dot live" : "status-dot"} />{connected ? "streaming" : "reconnecting"}</span>
          <div className="chart-ranges" aria-label="Chart range">
            {(["1M", "5M", "ALL"] as ChartRange[]).map((item) => (
              <button key={item} className={range === item ? "selected" : ""} onClick={() => setRange(item)}>{item}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="chart-canvas">
        <div className="chart-extremes" aria-hidden="true">
          <span>{high ? priceLabel(asset, high) : "—"}</span>
          <span>{low ? priceLabel(asset, low) : "—"}</span>
        </div>
        <svg
          viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
          role="img"
          aria-label={`${asset} price over the selected ${range.toLowerCase()} range`}
          onMouseMove={updateHover}
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <defs>
            <linearGradient id={`chart-fill-${asset}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#50e3a4" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#2ca6ff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`chart-line-${asset}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#78ed9b" />
              <stop offset="100%" stopColor="#53d9cf" />
            </linearGradient>
          </defs>
          {[0.22, 0.5, 0.78].map((position) => (
            <line key={position} className="chart-grid-line" x1={CHART_PADDING} x2={VIEWBOX_WIDTH - CHART_PADDING} y1={VIEWBOX_HEIGHT * position} y2={VIEWBOX_HEIGHT * position} />
          ))}
          {areaPath && <path className="chart-area" d={areaPath} fill={`url(#chart-fill-${asset})`} />}
          {linePath && <path className="chart-line" d={linePath} stroke={`url(#chart-line-${asset})`} />}
          {hoveredPoint && (
            <g className="chart-hover">
              <line x1={hoveredPoint.x} x2={hoveredPoint.x} y1={CHART_PADDING} y2={VIEWBOX_HEIGHT - CHART_PADDING} />
              <circle cx={hoveredPoint.x} cy={hoveredPoint.y} r="5" />
              <g transform={`translate(${Math.min(Math.max(hoveredPoint.x - 66, 8), VIEWBOX_WIDTH - 140)} ${Math.max(hoveredPoint.y - 49, 8)})`}>
                <rect width="132" height="38" rx="7" />
                <text x="9" y="15">{priceLabel(asset, hoveredPoint.price)}</text>
                <text className="chart-hover-time" x="9" y="29">{hoveredPoint.time > 1 ? timeLabel(hoveredPoint.time) : "Live mark"}</text>
              </g>
            </g>
          )}
        </svg>
        {!points.length && <div className="chart-waiting">The smooth line begins with the first Coinbase tick.</div>}
      </div>

      <div className="chart-axis">
        <span>{visibleTicks[0]?.time && visibleTicks[0].time > 1 ? timeLabel(visibleTicks[0].time) : "Session start"}</span>
        <span>{visibleTicks.at(-1)?.time && visibleTicks.at(-1)!.time > 1 ? timeLabel(visibleTicks.at(-1)!.time) : "Live"}</span>
      </div>
    </section>
  );
}
