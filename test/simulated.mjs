/* Compares the chance the engine gives with the share of simulated shots that go in. */
import assert from "node:assert/strict";
import { engine, asFired, IN } from "./helpers.mjs";
import { simulate } from "./reference.mjs";

export function check(P, places, tol, N = 1500) {
  for (const [x, y] of places) {
    const c = engine.buildCtx(P), r = engine.evalCell(c, x * IN, y * IN);
    let share = 0;
    for (let k = 0; k < c.balls; k++) share += simulate(P, asFired(c, r, x, y, k), N / c.balls, x * 7 + y + k).share / c.balls;
    assert.ok(Math.abs(r.chance - share) < tol, `(${x}, ${y}): says ${(100 * r.chance).toFixed(1)}%, really ${(100 * share).toFixed(1)}%`);
  }
}
