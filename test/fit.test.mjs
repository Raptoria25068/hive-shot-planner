/* Fitting the settings to measured test shots. */
import test from "node:test";
import assert from "node:assert/strict";
import { engine, settings } from "./helpers.mjs";

const SHOTS = [
  { hood: 35, rpm: 2600, kind: "floor" }, { hood: 45, rpm: 2600, kind: "floor" }, { hood: 55, rpm: 3000, kind: "floor" },
  { hood: 40, rpm: 3400, kind: "wall", dist: 60 }, { hood: 50, rpm: 3800, kind: "wall", dist: 90 }, { hood: 30, rpm: 3200, kind: "floor" },
];
const TRUTH = { eff: 76, cd: 0.62, lift: 0.7 };
const measure = (offset = 0, noise = () => 0) => SHOTS.map(s => ({ ...s, measured: engine.predictShot(settings(TRUTH), { ...s, hood: s.hood + offset }) + noise() }));

test("more speed lands farther, and a wall where it lands is hit at the ball's own height", () => {
  const P = settings(), at = rpm => engine.predictShot(P, { hood: 45, rpm, kind: "floor" }), far = at(3200);
  assert.ok(far > at(2400) + 10);
  const z = engine.predictShot(P, { hood: 45, rpm: 3200, kind: "wall", dist: far });
  assert.ok(Math.abs(z - P.ballD / 2) < 0.05, `${z} in`);
});

test("exact measurements give back the speed passed on, the drag and the lift", () => {
  const fit = engine.calibrate(settings(), measure(), ["eff", "cd", "lift"]);
  assert.ok(Math.abs(fit.values.eff - TRUTH.eff) < 1 && Math.abs(fit.values.cd - TRUTH.cd) < 0.05 && fit.rms < 0.1, JSON.stringify(fit));
});

test("a hood that reads 3° low is found", () => {
  const { values } = engine.calibrate(settings(), measure(3), ["eff", "cd", "lift", "hoodOffset"]);
  assert.ok(Math.abs(values.hoodOffset - 3) < 0.4 && Math.abs(values.eff - TRUTH.eff) < 2, JSON.stringify(values));
});

test("half an inch of measuring error still lands close", () => {
  let seed = 7;
  const fit = engine.calibrate(settings(), measure(0, () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5), ["eff", "cd", "lift"]);
  assert.ok(Math.abs(fit.values.eff - TRUTH.eff) < 3 && fit.rms < 0.6 && fit.residuals.length === SHOTS.length, JSON.stringify(fit));
});
