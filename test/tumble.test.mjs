/* The balls you watch: they go where the chance says they go, stay inside the panels and settle. */
import test from "node:test";
import assert from "node:assert/strict";
import { engine, settings, IN } from "./helpers.mjs";
import { hives } from "./reference.mjs";

const SPINS = [{}, { spinDir: "top" }, { topRatio: -0.4 }, { topRatio: -0.4, spinDir: "top" }];

test("one ball ends up where the chance's own bounce says", () => {
  let out = 0;
  for (const change of [...SPINS, { cor: 0.8 }]) for (const [x, y] of [[60, 24], [27, 27], [99, 27], [30, 45]]) {
    const c = engine.buildCtx(settings(change)), r = engine.evalCell(c, x * IN, y * IN), b = r.best;
    if (!b) continue;
    const [ball] = engine.rowOf(c, x, y).balls, stays = engine.capture(c, b.tr, c.cor).captured;
    assert.equal(ball.end === "in", stays, `${JSON.stringify(change)} (${x}, ${y})`);
    if (!stays) out++;
  }
  assert.ok(out < 20);
});

test("balls stay inside the CELL's panels and settle, whichever way they spin", () => {
  for (const change of SPINS) {
    const P = settings({ burstN: 4, ...change }), T = hives(P).find(t => t.target), c = engine.buildCtx(P), r = P.ballD / 2;
    const { balls } = engine.rowOf(c, 24, 24);
    assert.equal(balls.length, 4);
    for (const b of balls.filter(q => q.end === "in")) {
      const n = b.at.length / 6, end = [...b.at.subarray(6 * n - 6)], floorOf = f => f.n.reduce((s, m, k) => s + m * (end[k] - f.p[k] / IN), 0);
      for (const f of T.faces.slice(0, 6)) assert.ok(floorOf(f) < -r + 0.15, `${JSON.stringify(change)}: ${floorOf(f)} from ${f.name}`);
      const before = [...b.at.subarray(6 * n - 12, 6 * n - 6)];
      assert.ok(Math.hypot(...[0, 1, 2].map(k => end[k] - before[k])) < 0.05, "still moving at the end");
    }
  }
});

test("balls in the CELL never overlap by more than a hair", () => {
  const { balls } = engine.rowOf(engine.buildCtx(settings({ burstN: 4 })), 24, 24);
  for (const [i, a] of balls.entries()) for (const b of balls.slice(i + 1)) for (let t = b.from; ; t += engine.FRAME) {
    const p = Math.round((t - a.from) / engine.FRAME) * 6, q = Math.round((t - b.from) / engine.FRAME) * 6;
    if (p + 6 > a.at.length || q + 6 > b.at.length) break;
    assert.ok(Math.hypot(...[0, 1, 2].map(k => a.at[p + k] - b.at[q + k])) > 2.8 - 0.25, `at ${t} s`);
  }
});

test("a ball that misses drops to the tiles and stays on the field", () => {
  const c = engine.buildCtx(settings()), S = { cx: 72 * IN, cy: 24 * IN, vrx: 0, vry: 0, om: 0 };
  for (const v of [3, 5, 7]) {
    const [b] = engine.tumble(c, [engine.launch(c, S, 0.9, v, Math.PI / 2 + 0.6, false)]).balls, n = b.at.length, [x, y, z] = b.at.subarray(n - 6);
    assert.equal(b.end, "out"); assert.ok(x > 0 && x < 144 && y > 0 && y < 144 && z > 1.3, `${x}, ${y}, ${z}`);
  }
});
