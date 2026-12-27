/** TRP-183, TRP-185, TRP-186, TRP-187: the arrow of a trap's shot and the place of its area's name (core/trap-shot-mark.mjs). */
import { describe, it, expect } from "vitest";
import { shotArrow, arrowScale, nameSpot, overlap } from "../module/scripts/core/trap-shot-mark.mjs";

const S = 100;
const box = (cols, rows=cols) => ({ x: 300, y: 500, width: cols * S, height: rows * S, cols, rows });
const ANGLES = Array.from({ length: 72 }, (_, i) => i * 5);
const centre = b => ({ x: b.x + (b.width / 2), y: b.y + (b.height / 2) });
const pairs = points => points.flatMap((v, i) => ((i % 2) ? [] : [{ x: v, y: points[i + 1] }]));
/** The arrow in its own frame: how far along the direction, how far across. */
const framed = (arrow, b, angle) => pairs(arrow.points).map(p => {
  const a = angle * Math.PI / 180, x = p.x - centre(b).x, y = p.y - centre(b).y;
  return { along: (x * Math.cos(a)) + (y * Math.sin(a)), across: (y * Math.cos(a)) - (x * Math.sin(a)) };
});
const span = list => Math.max(...list) - Math.min(...list);
/** Points all along the outline of a polygon. */
const outline = points => pairs(points).flatMap((p, i, all) => {
  const q = all[(i + 1) % all.length];
  return Array.from({ length: 20 }, (_, k) => ({ x: p.x + ((q.x - p.x) * k / 20), y: p.y + ((q.y - p.y) * k / 20) }));
});
const within = (r, p, by=0) => (p.x > r.x - by) && (p.x < r.x + r.width + by) && (p.y > r.y - by) && (p.y < r.y + r.height + by);

describe.each([["1 × 1", box(1)], ["2 × 2", box(2)], ["3 × 1", box(3, 1)]])("the arrow of a trap of %s", (_, b) => {
  it("its tip is the farthest point, straight in the direction", () => {
    for ( const angle of ANGLES ) {
      const arrow = shotArrow(b, angle), c = centre(b), points = framed(arrow, b, angle);
      const tip = Math.atan2(arrow.tip.y - c.y, arrow.tip.x - c.x) * 180 / Math.PI;
      expect(Math.abs((((tip - angle) % 360) + 540) % 360 - 180)).toBeLessThan(0.01);
      expect(points.filter(p => p.along >= Math.max(...points.map(q => q.along)) - 0.01)).toHaveLength(1);
    }
  });
  it("a shaft and a head: over twice as long as wide, the head itself longer than wide", () => {
    for ( const angle of ANGLES ) {
      const p = framed(shotArrow(b, angle), b, angle), width = span(p.map(q => q.across));
      expect(span(p.map(q => q.along))).toBeGreaterThan(2 * width);
      expect(p[3].along - p[2].along).toBeGreaterThan(1.3 * width);
      expect(Math.abs(p[1].across - p[5].across)).toBeLessThan(width / 2);   // the shaft is thin beside it
    }
  });
  it("outside the token's squares at every angle, casing included, and close to them", () => {
    for ( const angle of ANGLES ) for ( const chip of [false, true] ) {
      const arrow = shotArrow(b, angle, { chip }), points = outline(arrow.points);
      expect(points.some(p => within(b, p, arrow.unit * 0.035))).toBe(false);
      if ( chip ) expect(within(b, arrow.chip, arrow.chip.radius * 0.7)).toBe(false);
      else expect(points.some(p => within(b, p, arrow.unit * 0.25))).toBe(true);
    }
  });
});

describe("what the arrow makes room for", () => {
  const b = box(1), name = { x: 250, y: 603, width: 200, height: 28 };
  it("a name under the token: past it when it points there, unmoved elsewhere", () => {
    for ( const angle of ANGLES ) {
      const arrow = shotArrow(b, angle, { avoid: [name] });
      expect(outline(arrow.points).some(p => within(name, p))).toBe(false);
    }
    expect(shotArrow(b, 90, { avoid: [name] }).tip.y).toBeGreaterThan(shotArrow(b, 90).tip.y + 20);
    for ( const angle of [0, 180, 270, 315] ) expect(shotArrow(b, angle, { avoid: [name] })).toEqual(shotArrow(b, angle));
  });
  it("the chip at its tail, in line with it", () => {
    const { chip, points, tip } = shotArrow(b, 0, { chip: true });
    expect(chip.y).toBeCloseTo(550);
    expect(chip.x + chip.radius).toBeCloseTo(points[0]);
    expect(tip.x).toBeGreaterThan(chip.x);
    expect(shotArrow(b, 0).chip).toBeNull();
  });
  it("zoomed out it grows, up to a limit; from zoom 1 on it keeps its size", () => {
    expect([1, 2.5].map(z => arrowScale(b, z))).toEqual([1, 1]);
    expect(arrowScale(b, 0.3)).toBeGreaterThan(1.5);
    expect(arrowScale(b, 0.05)).toBe(2.5);
    expect(shotArrow(b, 0, { scale: 2 }).unit).toBe(200);
  });
  it("a larger trap has a larger arrow, not one as large as it", () => {
    expect(shotArrow(box(2), 0).unit).toBeGreaterThan(130);
    expect(shotArrow(box(2), 0).unit).toBeLessThan(150);
  });
});

describe("the name of the area", () => {
  const view = { x: 0, y: 0, width: 1000, height: 800 }, size = { width: 125, height: 30 };
  const rect = (x, y, w, h) => [[x, y, x + w, y, x + w, y + h, x, y + h]];
  const placed = (polygons, avoid=[], v=view) => {
    const s = nameSpot(polygons, v, avoid, size);
    return s && { x: s.x, y: s.y, width: size.width * s.scale, height: size.height * s.scale };
  };
  it("inside the part of a line the screen shows", () => {
    const at = placed(rect(700, 300, 2000, 100));
    expect(at.x).toBeGreaterThanOrEqual(700);
    expect(at.x + at.width).toBeLessThanOrEqual(1000);
    expect(at.y).toBeGreaterThanOrEqual(300);
    expect(at.y + at.height).toBeLessThanOrEqual(400);
  });
  it("fitting nowhere: written at its smallest", () => {
    expect(placed(rect(500, 200, 40, 40)).width).toBeCloseTo(size.width * 0.7);
  });
  it("smaller in a line one square wide that goes down", () => {
    const at = placed(rect(500, 200, 100, 400));
    expect(at.width).toBeLessThan(100);
    expect([at.x >= 500, at.x + at.width <= 600]).toEqual([true, true]);
  });
  it("inside a diagonal line", () => {
    const at = placed([[300, 370, 370, 300, 770, 700, 700, 770]]);
    for ( const [x, y] of [[at.x, at.y], [at.x + at.width, at.y], [at.x, at.y + at.height], [at.x + at.width, at.y + at.height]] ) {
      expect(Math.abs(x - y)).toBeLessThanOrEqual(71);
    }
  });
  it("clear of a token standing in the middle", () => {
    const token = { x: 450, y: 300, width: 100, height: 100 };
    expect(overlap(placed(rect(200, 300, 600, 100), [token]), token)).toBe(false);
  });
  it("nothing of the area on the screen: no name; no room at all: still a name", () => {
    expect(placed(rect(2000, 300, 100, 100))).toBeNull();
    expect(placed(rect(500, 300, 40, 40))).not.toBeNull();
  });
});
