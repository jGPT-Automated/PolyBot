import { describe, expect, it } from "vitest";
import { buildSmoothPath, normalizeChartPoints } from "@/lib/chart";

describe("live chart geometry", () => {
  it("normalizes ordered price ticks into a padded chart viewport", () => {
    const points = normalizeChartPoints([
      { time: 1, price: 100 },
      { time: 2, price: 110 },
      { time: 3, price: 105 },
    ], 900, 240, 24);

    expect(points).toHaveLength(3);
    expect(points[0].x).toBe(24);
    expect(points.at(-1)?.x).toBe(876);
    expect(points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
    expect(points[1].y).toBe(24);
  });

  it("keeps a flat market centered instead of producing invalid coordinates", () => {
    const points = normalizeChartPoints([
      { time: 1, price: 100 },
      { time: 2, price: 100 },
    ], 400, 200, 20);

    expect(points[0].y).toBe(100);
    expect(points[1].y).toBe(100);
  });

  it("builds a smooth cubic path for live price history", () => {
    const points = normalizeChartPoints([
      { time: 1, price: 100 },
      { time: 2, price: 108 },
      { time: 3, price: 104 },
    ], 900, 240, 24);

    expect(buildSmoothPath(points)).toMatch(/^M [\d.-]+ [\d.-]+ C /);
    expect(buildSmoothPath(points.slice(0, 2))).toContain(" L ");
    expect(buildSmoothPath([])).toBe("");
  });
});
