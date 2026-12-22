/* The field and the HIVES, against the manual's own numbers (Section 9, TU06), and what happens to a
   ball around and inside them. */
import test from "node:test";
import assert from "node:assert/strict";
import { engine, settings, spots, NECTAR, IN, DEG } from "./helpers.mjs";
import { hives, frame } from "./reference.mjs";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} against ${b}`);

test("the raised opening runs from 53.5 to 65.6 in up (Figure 9-10)", () => {
  const zs = engine.geometry(engine.buildCtx(settings())).cells.find(q => q.target).outer.map(p => p[2]);
  near(Math.min(...zs), 53.5, 0.05, "bottom"); near(Math.max(...zs), 65.6, 0.05, "top");
});

test("every corner of all four CELLS matches a model built straight from the figures", () => {
  for (const [hive, raised, otherRaised] of [["red", "aud", "opposite"], ["blue", "far", "opposite"], ["red", "far", "same"]]) {
    const P = settings({ hive, raised, otherRaised }), mine = engine.geometry(engine.buildCtx(P)).cells, theirs = hives(P);
    assert.equal(mine.length, 4);
    for (const q of mine) {
      const r = theirs.find(t => t.hive === q.hive && t.raised === q.raised);
      r.corners.forEach((p, i) => p.forEach((v, k) => near(q.outer[i][k], v / IN, 0.02, `${q.hive} corner ${i}`)));
    }
  }
});

test("the lowest edge of a lowered CELL is about 31 in up, rim included (30.6 in to the bottom of the HIVE, Figure 9-8)", () => {
  const low = engine.geometry(engine.buildCtx(settings())).cells.find(q => q.own && !q.raised);
  const z = Math.min(...low.outer.map(p => p[2])) - engine.HIVE.rim / Math.cos(30 * DEG);
  near(z, 31, 0.6, "lowest edge");
});

test("the frame stands on its corners and carries both pivots (Figure 9-8)", () => {
  const c = engine.buildCtx(settings()), bars = engine.geometry(c).bars, want = frame(settings());
  assert.equal(bars.length, want.length);
  for (const [a, b, r] of want) assert.ok(bars.some(q => Math.hypot(...a.map((v, k) => v / IN - q[k])) < 0.02 && Math.hypot(...b.map((v, k) => v / IN - q[k + 3])) < 0.02 && Math.abs(q[6] - r / IN) < 1e-9));
});

test("a robot can't stand in the frame's sides, on a FLOWER or through a wall, but fits under the HIVE", () => {
  const c = engine.buildCtx(settings()), at = (x, y) => engine.canStand(c, x * IN, y * IN);
  for (const [x, y] of [[49.5, 72], [49.5, 90], [94.5, 55], [72, 5], [8, 72], [48, 135], [96, 8], [10, 48], [135, 96], [60, 72]]) assert.equal(at(x, y), false, `${x}, ${y}`);
  for (const [x, y] of [[72, 72], [72, 30], [9, 9], [135, 135], [36, 72], [20, 48]]) assert.equal(at(x, y), true, `${x}, ${y}`);
});

test("a match starts with red's audience CELL up and blue's far one (Section 10.3.1)", () => {
  assert.deepEqual(engine.START_UP, { red: "aud", blue: "far" });
});

test("tipping takes 8 POLLEN, or 3 NECTAR and 3 POLLEN, and no fewer (Event Field Setup Guide, Section 12)", () => {
  const { pollen, nectar } = engine.BALLS, tips = g => g >= engine.TIP_GRAMS;
  assert.ok(tips(8 * pollen.ballM) && !tips(7 * pollen.ballM));
  assert.ok(tips(3 * nectar.ballM + 3 * pollen.ballM) && !tips(3 * nectar.ballM + 2 * pollen.ballM));
  assert.equal(engine.ballsToTip(pollen.ballM), 8);
  assert.equal(engine.ballsToTip(pollen.ballM, 3 * nectar.ballM), 3);
});

test("no hit on a CELL or the frame slips between flight steps", () => {
  const c = engine.buildCtx(settings({ raised: "far" })), S = { cx: 72 * IN, cy: 30 * IN, vrx: 0, vry: 0, om: 0 };
  const path = new Float64Array(3 * 7000), hits = dt => {
    const out = [];
    for (let deg = 25; deg <= 60; deg += 2) for (let v = 5.5; v <= 9; v += 0.25) {
      const t = engine.fly(c, engine.launch(c, S, deg * DEG, v, Math.PI / 2, false), "mouth", { path, dt });
      out.push(Math.min(...c.solids.map(([, s]) => engine.closestPass(c, s, path, t.n)?.gap ?? 1)));
    }
    return out;
  };
  const fine = hits(0.0005), coarse = hits(engine.STEP);
  assert.ok(fine.filter(g => g < 0).length > 20, "needs hits to mean anything");
  // Closest pass within 0.05 in, so nothing that clearly hits is ever called clear.
  fine.forEach((g, i) => { if (Math.min(g, coarse[i]) > -2 * IN && Math.min(g, coarse[i]) < 6 * IN) near(coarse[i] / IN, g / IN, 0.12, `shot ${i}`); if (g < -0.12 * IN) assert.ok(coarse[i] < 0); });
});

/* A ball halfway up the opening, moving at v along (across, out of the CELL, up from its floor). */
function entering(c, v, across, out, up) {
  const q = c.tq, n = Math.hypot(across, out, up), h = c.Hp * 0.45 - q.drop, k = v / n;
  return {
    x: q.px, y: q.py + q.a2 * q.u[1] + h * q.w[1], z: q.pz + q.a2 * q.u[2] + h * q.w[2],
    vx: k * across, vy: k * (out * q.u[1] + up * q.w[1]), vz: k * (out * q.u[2] + up * q.w[2]),
  };
}

test("a gentle drop into the CELL stays in", () => {
  const c = engine.buildCtx(settings());
  assert.equal(engine.capture(c, entering(c, 2.5, 0, -1, -0.8), 0.5, 0.8).captured, true);
});

test("a hard, flat shot with a very bouncy ball comes back out", () => {
  const c = engine.buildCtx(settings());
  assert.equal(engine.capture(c, entering(c, 9, 0, -1, -0.05), 0.9, 0.95).captured, false);
});

test("a dead ball never escapes", () => {
  const c = engine.buildCtx(settings());
  for (const [v, out, up] of [[9, -1, -0.05], [6, -1, 0.3], [4, -0.5, -1]]) assert.equal(engine.capture(c, entering(c, v, 0, out, up), 0, 0.8).captured, true, `${v} m/s`);
});

test("a ball never gains energy inside the CELL", () => {
  const c = engine.buildCtx(settings()), { trace } = engine.capture(c, entering(c, 7, 0.3, -1, -0.2), 0.6, 0.85, true);
  const energy = p => p.sp ** 2 / 2 + 9.80665 * p.z;
  for (const p of trace) assert.ok(energy(p) <= energy(trace[0]) + 1e-6, `rose at ${p.t} s`);
});

test("stopping a bounce early, once the ball can't climb out, never changes the answer", () => {
  const c = engine.buildCtx(settings());
  let out = 0;
  for (let v = 3; v <= 10; v += 0.5) for (const up of [-1, -0.4, 0, 0.3]) for (const e of [0.5, 0.75, 0.9]) {
    const b = entering(c, v, 0.1, -1, up), full = engine.capture(c, b, e, 0.8, true).captured;
    assert.equal(engine.capture(c, b, e, 0.8).captured, full, `${v} m/s, up ${up}, bounce ${e}`);
    if (!full) out++;
  }
  assert.ok(out > 5, "needs some that come out");
});

test("with a fixed hood, very bouncy balls lose spots to bouncing out and dead ones lose none", () => {
  const lost = cor => { const c = engine.buildCtx(settings({ ...NECTAR, cor, hood: { mode: "fixed", v: 60 } })); return spots(18).filter(([x, y]) => engine.evalCell(c, x * IN, y * IN).best?.kept < 0.5).length; };
  assert.equal(lost(0), 0);
  assert.ok(lost(0.95) > 0);
});
