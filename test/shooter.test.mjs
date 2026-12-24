/* The flywheel: against a simulation of the ball rolling through, and of the motor speeding back up. */
import test from "node:test";
import assert from "node:assert/strict";
import { engine, settings, IN, NECTAR } from "./helpers.mjs";
import { throughHood } from "./reference.mjs";

const RPM = Math.PI / 30;

test("a ball slows the wheel as much as in a simulation of it rolling through", () => {
  for (const [inertia, topRatio] of [[1, 0], [4, 0], [12, 0], [4, 0.5], [4, -0.4]]) {
    // No squeeze loss and full grip, so both models describe the same thing.
    const c = engine.buildCtx(settings({ ...NECTAR, inertia, topRatio, eff: 100, compression: 1e-6, gripOnset: 1e-9 }));
    const omega = 3000 * RPM, sim = throughHood({ m: c.m, r: c.r, R: c.Rc, I: c.I, omega, top: topRatio });
    const dip = 1 - sim.omega / omega;
    assert.ok(Math.abs(c.dip - dip) < 0.03 * dip, `${inertia} lb·in², top ${topRatio}: ${(100 * c.dip).toFixed(2)}% against ${(100 * dip).toFixed(2)}%`);
    assert.ok(Math.abs(3000 * c.vPerRpm - sim.v) < 0.01 * sim.v, `ball ${3000 * c.vPerRpm} m/s against ${sim.v}`);
  }
});

test("with a fixed hood the ball leaves at half the wheel's surface speed, with full backspin", () => {
  const c = engine.buildCtx(settings({ eff: 100, inertia: 1e6, compression: 1e-6, gripOnset: 1e-9 }));
  assert.ok(Math.abs(c.vPerRpm * 3000 - 3000 * RPM * 2 * IN / 2) < 1e-3);
  assert.ok(Math.abs(c.roll - 1) < 1e-9);
});

test("a second wheel turning backward spins the ball as much as in the simulation, and topspin is the same the other way", () => {
  for (const topRatio of [0.5, 0, -0.2, -0.4]) {
    const P = { topRatio, eff: 100, inertia: 1e6, compression: 1e-6, gripOnset: 1e-9 }, c = engine.buildCtx(settings(P)), sim = throughHood({ m: c.m, r: c.r, R: c.Rc, I: c.I, omega: 3000 * RPM, top: topRatio });
    const spin = c.roll / c.re * sim.v;
    assert.ok(Math.abs(spin - sim.spin) < 0.01 * Math.abs(sim.spin), `top ${topRatio}: ${spin} rad/s against ${sim.spin}`);
    assert.equal(engine.buildCtx(settings({ ...P, spinDir: "top" })).roll, -c.roll);
  }
});

test("the wheel recovers as fast as its motor's torque allows", () => {
  for (const change of [{}, { motors: 2 }, { gear: 0.75 }, { inertia: 10, motor: "rev" }]) {
    const P = settings(change), c = engine.buildCtx(P), M = engine.MOTORS[P.motor], free = M.rpm * P.gear;
    // Euler steps on torque = stall * (1 - speed / free speed).
    let w = 2500, dt = 1e-4;
    for (let t = 0; t < 0.3 - 1e-9; t += dt) w += dt * P.motors * M.torque / P.gear * (1 - w / free) / c.I / RPM;
    const got = c.after(2500, 0.3, 1e9);
    assert.ok(Math.abs(got - w) < 0.005 * w, `${JSON.stringify(change)}: ${got} rpm against ${w}`);
  }
});

test("one 6000 rpm motor puts back hundreds of rpm a second on a 4 lb·in² wheel, not thousands", () => {
  const gain = engine.buildCtx(settings()).after(3000, 0.1, 1e9) - 3000;
  assert.ok(gain > 40 && gain < 100, `${gain} rpm in 0.1 s`);
});

test("the wheel never recovers past its set speed, and never beyond what the motor holds", () => {
  const c = engine.buildCtx(settings());
  assert.equal(c.after(2990, 5, 3000), 3000);
  assert.equal(engine.topSpeed(settings()), 5800);
  assert.equal(c.rpm[1], 5800);
  assert.equal(engine.buildCtx(settings({ gear: 0.5 })).rpm[1], 2900);
});

test("a heavier ball takes more from the wheel and leaves a little slower", () => {
  const a = engine.buildCtx(settings()), b = engine.buildCtx(settings({ ballM: 24.9 * 1.05 }));
  assert.ok(b.dip > a.dip && b.vPerRpm < a.vPerRpm);
});

test("a light wheel that recovers slowly loses balls later in the row; a heavy, quick one doesn't", () => {
  const later = change => { const c = engine.buildCtx(settings({ ...NECTAR, spinDir: "top", burstN: 4, ...change })), r = engine.evalCell(c, 100 * IN, 20 * IN); return r.best.each; };
  const heavy = later({ inertia: 25, motors: 2, burstGap: 0.4 }), light = later({ inertia: 1, burstGap: 0.1 });
  assert.ok(Math.min(...heavy) > 0.99, `heavy ${heavy}`);
  assert.ok(Math.min(...light) < Math.max(...light) - 0.1, `light ${light}`);
});

test("without any dip every ball in a row has the same chance", () => {
  const { each } = engine.evalCell(engine.buildCtx(settings({ burstN: 4, inertia: 1e6 })), 30 * IN, 20 * IN).best;
  for (const p of each) assert.ok(Math.abs(p - each[0]) < 1e-6);
});

test("nobody can shoot more than four balls in a row: G407", () => {
  assert.equal(engine.buildCtx(settings({ burstN: 9 })).balls, 4);
});
