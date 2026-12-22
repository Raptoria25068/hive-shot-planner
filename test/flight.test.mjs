/* The ball in the air, against formulas and a finer integrator. */
import test from "node:test";
import assert from "node:assert/strict";
import { engine, settings, IN, DEG } from "./helpers.mjs";
import * as ref from "./reference.mjs";

const G = 9.80665, S = { cx: 0, cy: 0, vrx: 0, vry: 0, om: 0 };
const flat = { D: 0, dhx: 1, dhy: 0 };

test("without air, the ball follows the exact parabola", () => {
  const c = engine.buildCtx(settings({ cd: 0, lift: 0 }));
  for (const [deg, v, D] of [[45, 7, 2], [30, 8, 2.6], [60, 6.5, 1.2]]) {
    const a = deg * DEG, r = engine.fly(c, engine.launch(c, S, a, v, 0, false), "reach", { ...flat, D });
    const exact = c.h + D * Math.tan(a) - G * D * D / (2 * (v * Math.cos(a)) ** 2);
    assert.ok(r.reached && Math.abs(r.z - exact) < 0.0005, `${deg}°: ${r.z} against ${exact}`);
  }
});

test("without air, range on the floor matches the formula", () => {
  const c = engine.buildCtx(settings({ cd: 0, lift: 0 })), v = 6, a = 50 * DEG, h = c.h - c.r;
  const exact = v * Math.cos(a) / G * (v * Math.sin(a) + Math.sqrt((v * Math.sin(a)) ** 2 + 2 * G * h));
  const r = engine.fly(c, engine.launch(c, S, a, v, 0, false), "floor");
  assert.ok(Math.abs(r.s - exact) < 0.001, `${r.s} m against ${exact} m`);
});

test("without air, height and speed trade off exactly: energy is kept", () => {
  const c = engine.buildCtx(settings({ cd: 0, lift: 0 })), L = engine.launch(c, { ...S, cx: 60 * IN, cy: 20 * IN }, 65 * DEG, 6, Math.PI / 2, false);
  const t = engine.fly(c, L, "mouth"), e0 = 18 + G * L.ez, e1 = (t.vx ** 2 + t.vy ** 2 + t.vz ** 2) / 2 + G * t.z;
  assert.ok(t.crossed && Math.abs(e1 - e0) < 0.002, `${e0} J/kg to ${e1}`);
});

test("a long fall settles at the terminal speed", () => {
  const c = engine.buildCtx(settings({ lift: 0, cd: 2 })), want = Math.sqrt(G / c.kd), path = new Float64Array(3 * 400);
  const L = { ex: 0, ey: 0, ez: 60, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
  engine.fly(c, L, "floor", { path });
  const v = (path[3 * 300 + 2] - path[3 * 301 + 2]) / engine.STEP;
  assert.ok(Math.abs(v - want) < 0.01 * want, `${v} m/s against ${want}`);
});

test("drag slows a ball the way the formula says: speed falls off as e^(-kx)", () => {
  const c = engine.buildCtx(settings({ lift: 0 })), path = new Float64Array(3 * 400), v = 500;   // so fast that gravity hardly matters
  engine.fly(c, { ex: 0, ey: 0, ez: 50, vx: v, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, "floor", { path, dt: 1e-5 });
  const n = 300, x = path[3 * n], exact = Math.log(1 + c.kd * v * n * 1e-5) / c.kd;
  assert.ok(Math.abs(x - exact) < 1e-4 * exact, `${x} m against ${exact}`);
});

test("backspin lifts, topspin drops, and neither pushes sideways", () => {
  const c = engine.buildCtx(settings()), fall = roll => {
    c.roll = roll;
    return engine.fly(c, engine.launch(c, S, 40 * DEG, 7, 0, false), "reach", { ...flat, D: 2 });
  };
  const none = fall(0), back = fall(1), top = fall(-1);
  assert.ok(back.z > none.z + 0.01 && top.z < none.z - 0.01, `${top.z}, ${none.z}, ${back.z}`);
  for (const r of [none, back, top]) assert.ok(Math.abs(r.lat) < 1e-9);
});

test("8 ms steps land within 0.01 in of a 0.5 ms fourth-order run", () => {
  const c = engine.buildCtx(settings());
  let worst = 0;
  for (const [x, y] of [[20, 20], [60, 20], [120, 40], [130, 15]]) {
    const { best: b } = engine.evalCell(c, x * IN, y * IN), ball = { m: c.m, r: c.r, rho: 1.2, cd: 0.45, lift: 0.6 };
    let p = [b.L.ex, b.L.ey, b.L.ez], v = [b.L.vx, b.L.vy, b.L.vz];
    const w = [b.L.wx, b.L.wy, b.L.wz], n = Math.round(b.tr.t / 0.0005);
    for (let i = 0; i < n; i++) [p, v] = ref.step(ball, p, v, w, b.tr.t / n);
    worst = Math.max(worst, Math.hypot(p[0] - b.tr.x, p[1] - b.tr.y, p[2] - b.tr.z) / IN);
  }
  assert.ok(worst < 0.01, `${worst} in`);
});
