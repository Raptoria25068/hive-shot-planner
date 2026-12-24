/* What the page promises: Guaranteed means it, and the shot shown is the best one. Checked by
   firing thousands of shots in reference.mjs, which shares no code with the engine. */
import test from "node:test";
import assert from "node:assert/strict";
import { engine, settings, asFired, NECTAR, IN, DEG } from "./helpers.mjs";
import { simulate, random } from "./reference.mjs";
import { together } from "../engine/chance.js";

const solve = (P, x, y) => { const c = engine.buildCtx(P); return [c, engine.evalCell(c, x * IN, y * IN)]; };

test("the chance of landing inside a shape matches counting random points", () => {
  const R = random(3), poly = engine.clip([[0.1, 1, 0.04], [-1, 0.1, -0.2], [1, 0, -0.2], [-0.54, -0.84, -0.29], [0.54, -0.84, -0.29]]);
  for (const [s, w, a, b, rho] of [[0, 0.15, 0.05, 0.06, 0], [0.12, 0.1, 0.08, 0.05, 0.8], [0.3, 0.2, 0.06, 0.1, -0.5], [0, 0.5, 0.02, 0.1, 0.2]]) {
    let n = 0; const N = 40000;
    for (let i = 0; i < N; i++) {
      const z = R.n(), x = s + a * z, y = w + b * (rho * z + Math.sqrt(1 - rho * rho) * R.n());
      if (0.1 * x + y >= 0.04 && -x + 0.1 * y >= -0.2 && x >= -0.2 && -0.54 * x - 0.84 * y >= -0.29 && 0.54 * x - 0.84 * y >= -0.29) n++;
    }
    const p = engine.insideChance(poly, s, w, a * a, rho * a * b, b * b);
    assert.ok(Math.abs(p - n / N) < 0.01, `${p} against ${n / N}`);
  }
});

test("Guaranteed spots really score at least 99 times in 100", () => {
  for (const [change, places] of [[{}, [[21, 39], [39, 39], [105, 39]]], [{ spinDir: "top" }, [[9, 9], [75, 21], [105, 33]]], [{ ...NECTAR, raised: "far", spinDir: "top" }, [[27, 111], [75, 123], [99, 111]]]]) {
    const P = settings(change);
    for (const [x, y] of places) {
      const [c, r] = solve(P, x, y);
      assert.ok(r.chance >= 0.997, `(${x}, ${y}) is ${r.chance}`);
      const s = simulate(P, asFired(c, r, x, y), 1000, x);
      assert.ok(s.share >= 0.99, `(${x}, ${y}): ${s.share} ${JSON.stringify(s.why)}`);
    }
  }
});

test("beside the HIVE, the shot is aimed to one side to get past both CELLS", () => {
  // Aimed at the middle, the ball clips the front rim of its own CELL on the way up. The old engine said 100%.
  const P = settings(), [c, r] = solve(P, 81, 45), b = r.best, S = r.S;
  const middle = engine.aimSpeed(c, S, [c.M0[0], c.M0[1] + 6 * IN * c.wH[1], c.M0[2] + 6 * IN * c.wH[2]], b.alpha);
  const path = new Float64Array(3 * 400), n = engine.fly(c, engine.launch(c, S, b.alpha, middle.v, middle.psi, false), "mouth", { path }).n;
  assert.ok(engine.closestPass(c, c.tq, path, n).gap < 0, "the middle clips the rim");
  assert.ok(simulate(P, { x: 81, y: 45, hood: b.alpha, heading: middle.psi, rpm: middle.v / c.vPerRpm, vPerRpm: c.vPerRpm, spinPerMps: c.roll / c.re }, 400).share < 0.4);
  const real = simulate(P, asFired(c, r, 81, 45), 1000).share;
  assert.ok(real > 0.8 && real < 0.95 && Math.abs(r.chance - real) < 0.04, `says ${r.chance}, really ${real}`);
});

test("ways to miss that share a cause are counted together", () => {
  const R = random(9), way = (d, ...m) => ({ d, m, sig: Math.hypot(...m) });
  for (const ways of [[way(1, 1, 0, 0), way(0.5, 0.9, 0.3, 0)], [way(0.2, 1, 0, 0), way(0.4, -1, 0.5, 0), way(1, 0, 0.3, 1)], [way(0.5, 1, 1, 0), way(0.5, 2, 2, 0)]]) {
    let n = 0; const N = 40000;
    for (let i = 0; i < N; i++) { const z = [R.n(), R.n(), R.n()]; if (ways.every(w => w.d + w.m.reduce((a, m, k) => a + m * z[k], 0) > 0)) n++; }
    const p = together(ways)(ways.map(w => w.d));
    assert.ok(Math.abs(p - n / N) < 0.012, `${p} against ${n / N}`);
  }
});

const beaten = (change, places) => {
  const P = settings(change), c = engine.buildCtx(P);
  for (const [x, y] of places) {
    const best = engine.evalCell(c, x * IN, y * IN).chance;
    let found = 0;
    for (let deg = 31; deg <= 75; deg += 4) {
      const alone = engine.buildCtx({ ...P, hood: { mode: "fixed", v: deg } });
      found = Math.max(found, engine.evalCell(alone, x * IN, y * IN).chance);
    }
    assert.ok(best >= found - 0.02, `(${x}, ${y}): ${best}, but a fixed hood gets ${found}`);
  }
};
test("no other hood angle or aim point beats the one shown by 2 points", () => beaten({}, [[27, 63], [117, 81], [63, 36], [135, 45]]));
// Close to the HIVE a moving robot has to aim far off to one side. The first solver gave up on some of these and said 0%.
test("nor while driving or turning, even right beside the HIVE", () => {
  beaten({ hive: "blue", raised: "far", speed: 40, dirAngle: 90 }, [[87, 106], [84, 103], [97, 104.5], [90, 101.5], [120, 110]]);
  beaten({ speed: 60, dirAngle: 180 }, [[60, 36], [72, 44], [30, 40]]);
  beaten({ rot: 180, exitFwd: 6 }, [[60, 36], [100, 40]]);
});

test("drag and lift are separate unknowns: doubt about both spreads shots more than doubt about one", () => {
  const spread = P => solve(P, 120, 40)[1].best;
  const b = spread(settings({ eHood: 0, eHead: 0, eRpm: 0, eSpd: 0, ePos: 0, eField: 0 }));
  const [drag, lift] = b.errors.filter(e => e.name === "air").map(e => e.g[1]);
  assert.ok(drag * lift < 0, "more drag drops the ball, more lift raises it");
  assert.ok(Math.abs(b.c22 - (drag * drag + lift * lift)) < 1e-12, "added as separate errors, not cancelled");
});

test("smaller errors never lower the chance, and a ± covers 19 shots in 20", () => {
  let last = 0;
  for (const k of [2, 1, 0.5]) {
    const p = solve(settings({ eHood: 0.5 * k, eHead: 0.5 * k, eRpm: 30 * k, eSpd: 2 * k, ePos: k, eAero: 20 * k, eField: k }), 125, 80)[1].chance;
    assert.ok(p >= last); last = p;
  }
  const c = engine.buildCtx(settings({ eHood: 1 }));
  assert.ok(Math.abs(1 - 2 * engine.tail(1 * DEG / c.err.hood) - 0.9545) < 1e-3);
});

test("levels are bands of the chance", () => {
  assert.deepEqual([1, 0.997, 0.9969, 0.7, 0.69, 0.2, 0.19, 0].map(engine.levelOf), [3, 3, 2, 2, 1, 1, 0, 0]);
});

test("the solver says why nothing goes in", () => {
  const why = (change, x, y) => solve(settings(change), x, y)[1].why;
  assert.equal(why({}, 49.5, 72), "keepout");
  assert.equal(why({ rpm: { mode: "range", lo: 0, hi: 1200 } }, 130, 20), "slow");
  assert.equal(why({ hood: { mode: "fixed", v: 30 } }, 72, 36), "flat");
});
