export type PriceTick = {
  time: number;
  price: number;
};

export type ChartPoint = PriceTick & {
  x: number;
  y: number;
};

export function normalizeChartPoints(
  ticks: PriceTick[],
  width: number,
  height: number,
  padding: number,
): ChartPoint[] {
  if (!ticks.length) return [];

  const prices = ticks.map((tick) => tick.price);
  const minimumPrice = Math.min(...prices);
  const maximumPrice = Math.max(...prices);
  const priceRange = maximumPrice - minimumPrice;
  const firstTime = ticks[0].time;
  const timeRange = ticks.at(-1)!.time - firstTime;
  const drawableWidth = Math.max(0, width - padding * 2);
  const drawableHeight = Math.max(0, height - padding * 2);

  return ticks.map((tick, index) => {
    const timeProgress = timeRange > 0
      ? (tick.time - firstTime) / timeRange
      : ticks.length > 1 ? index / (ticks.length - 1) : 0.5;
    const priceProgress = priceRange > 0 ? (tick.price - minimumPrice) / priceRange : 0.5;

    return {
      ...tick,
      x: padding + timeProgress * drawableWidth,
      y: padding + (1 - priceProgress) * drawableHeight,
    };
  });
}

export function buildSmoothPath(points: ChartPoint[]): string {
  if (!points.length) return "";
  const [first, ...rest] = points;
  if (!rest.length) return `M ${first.x} ${first.y}`;
  if (points.length === 2) return `M ${first.x} ${first.y} L ${rest[0].x} ${rest[0].y}`;

  return rest.reduce((path, point, index) => {
    const previous = points[index];
    const midpoint = (previous.x + point.x) / 2;
    return `${path} C ${midpoint} ${previous.y}, ${midpoint} ${point.y}, ${point.x} ${point.y}`;
  }, `M ${first.x} ${first.y}`);
}
