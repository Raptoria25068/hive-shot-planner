/* No shot is drawn going through a CELL, the frame or the robot. Measured against the shapes the page draws, not
   the engine's own distances. Mostly spots under and beside the HIVES, where the gaps are tight. */
import test from "node:test";
import assert from "node:assert/strict";
import { engine, settings, IN } from "./helpers.mjs";

const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* How far outside a CELL's drawn box a point is, at least. Below zero is inside. */
function boxOf({ inner, outer }) {
  const mid = [0, 1, 2].map(m => [...inner, ...outer].reduce((t, p) => t + p[m], 0) / 10);
  const face = (a, b, d) => { let n = cross(sub(b, a), sub(d, a)); const k = (dot(n, sub(mid, a)) > 0 ? -1 : 1) / Math.hypot(...n); n = n.map(v => v * k); return [n, dot(n, a)]; };
  const faces = [face(inner[0], inner[1], inner[2]), face(outer[0], outer[1], outer[2]), ...inner.map((p, k) => face(p, inner[(k + 1) % 5], outer[k]))];
  return p => Math.max(...faces.map(([n, d]) => dot(n, p) - d));
}
const tubeOf = b => {
  const a = b.slice(0, 3), d = sub(b.slice(3, 6), a), long = dot(d, d);
  return p => { const t = dot(sub(p, a), d) / long; return t < 0 || t > 1 ? Infinity : Math.hypot(...sub(p, a.map((v, m) => v + t * d[m]))) - b[6]; };
};

const UNDER = [[78.8, 65.6], [79, 68], [72, 66], [66, 60], [80, 78], [72, 90], [60, 24], [72, 40], [36, 72], [108, 72], [100, 110], [18, 9]];
for (const change of [{ raised: "far", otherRaised: "same" }, {}]) test(`shots stop at what they hit, ${change.raised || "audience"} CELL up`, () => {
  const c = engine.buildCtx(settings({ hood: { mode: "range", lo: 30, hi: 82 }, burstN: 4, ...change })), geo = engine.geometry(c), r = c.r / IN;
  const boxes = geo.cells.filter(q => !q.target).map(boxOf), target = boxOf(geo.cells.find(q => q.target)), tubes = geo.bars.map(tubeOf);
  let good = 0, blocked = 0;
  for (const [x, y] of UNDER) {
    const d = engine.spotDetail(c, x, y);
    if (!d.path) continue;
    for (const { path, end } of [d, ...d.twenty]) {
      if (end === "in") good++; else if (end === "blocked") blocked++;
      let least = Infinity, inside = Infinity;
      for (let i = 0; i + 5 < path.length; i += 3) for (let k = 0; k <= 8; k++) {
        const p = [0, 1, 2].map(m => path[i + m] + k / 8 * (path[i + 3 + m] - path[i + m]));
        least = Math.min(least, ...boxes.map(f => f(p)), ...tubes.map(f => f(p) - r));
        if (end === "blocked") inside = Math.min(inside, target(p));
      }
      // Beside a corner a box's faces read closer than it is, so for the CELLS only being inside counts.
      assert.ok(least > -0.06, `${end} from ${x}, ${y} goes ${-least} in into something`);
      assert.ok(inside > -0.06, `blocked from ${x}, ${y} goes ${-inside} in into the raised CELL`);
    }
    const turn = d.heading * Math.PI / 180, robot = ([px, py, z]) => Math.max(Math.abs((px - x) * Math.cos(turn) + (py - y) * Math.sin(turn)) - 9, Math.abs((py - y) * Math.cos(turn) - (px - x) * Math.sin(turn)) - 9, z - 13);
    for (const b of engine.rowOf(c, x, y).balls) for (let k = 0; k + 5 < b.at.length; k += 6) {
      const p = [...b.at.subarray(k, k + 3)];
      assert.ok(robot(p) > -0.05, `a ball from ${x}, ${y} is ${-robot(p)} in into the robot at ${p}`);
      const least = Math.min(...boxes.map(f => f(p)), ...tubes.map(f => f(p) - r));
      assert.ok(least > -0.3, `a ball from ${x}, ${y} is ${-least} in into something at ${p}`);
    }
  }
  assert.ok(good > 20 && blocked > 20, `${good} went in, ${blocked} were blocked`);
});
