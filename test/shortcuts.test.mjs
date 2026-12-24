/* Every shortcut the engine takes to answer sooner, against the long way round. */
import test from "node:test";
import assert from "node:assert/strict";
import { engine, settings, spots, NECTAR, IN, DEG } from "./helpers.mjs";
import { LANE, board, flyTogether } from "../engine/flight.js";
import { answer } from "../engine/worker.js";

const SETUPS = [{}, { spinDir: "top" }, { ...NECTAR, raised: "far" }, { speed: 30, rot: 60 }, { speed: 30, lead: false }, { lift: 0 }];

test("balls flown together land where each one lands alone, to the last digit", () => {
  for (const change of SETUPS) {
    const c = engine.buildCtx(settings(change)), S = { cx: 33 * IN, cy: 39 * IN, vrx: 0, vry: 0, om: 0 }, aim = Math.atan2(c.M0[1] - S.cy, c.M0[0] - S.cx);
    const lanes = new Float64Array(4 * LANE), crossed = new Uint8Array(4);
    let went = 0, short = 0;
    for (let deg = 40; deg <= 75; deg += 5) for (let v = 4; v < 10; v += 0.5) {
      const four = [0, 1, 2, 3].map(k => [engine.launch(c, S, deg * DEG, v + 0.13 * k, aim + 0.02 * k, false), 1 + 0.1 * k, 1 - 0.1 * k]);
      four.forEach(([L, drag, lift], k) => board(c, lanes, k, L, drag, lift));
      flyTogether(c, lanes, 4, crossed);
      four.forEach(([L, drag, lift], k) => {
        const t = engine.fly(c, L, "mouth", { drag, lift });
        assert.equal(!!crossed[k], t.crossed);
        if (!t.crossed) { short++; return; }
        went++; assert.deepEqual(Array.from(lanes.subarray(k * LANE, k * LANE + 6)), [t.x, t.y, t.z, t.vx, t.vy, t.vz]);
      });
    }
    assert.ok(went > 5 && short > 5, `${went} went, ${short} fell short`);
  }
});

test("a ball's closest pass is the closest of all its steps, the last one too", () => {
  for (const change of SETUPS.slice(0, 3)) {
    const c = engine.buildCtx(settings(change)), path = new Float64Array(3 * engine.MAX_POINTS);
    for (const [x, y] of spots(36)) for (let deg = 30; deg <= 75; deg += 15) for (let v = 4; v < 9; v += 0.9) {
      const S = { cx: x * IN, cy: y * IN, vrx: 0, vry: 0, om: 0 }, L = engine.launch(c, S, deg * DEG, v, Math.atan2(c.M0[1] - S.cy, c.M0[0] - S.cx) + 0.1, false), { n } = engine.fly(c, L, "mouth", { path });
      for (const [name, solid] of c.solids) {
        let least = Infinity;
        for (let i = 0; i < n; i++) least = Math.min(least, engine.closestPass(c, solid, path.subarray(3 * i, 3 * i + 6), 1)?.gap ?? Infinity);
        assert.equal(engine.closestPass(c, solid, path, n)?.gap ?? Infinity, least, `${name} from ${x}, ${y} at ${deg}° and ${v} m/s`);
      }
    }
  }
});

test("What if's levels are the levels of the full chances, however the field is split up", () => {
  for (const change of [...SETUPS.slice(0, 4), { burstN: 4, inertia: 1.5 }]) {
    const P = settings(change), c = engine.buildCtx(P), full = [0, 0, 0, 0];
    for (const [x, y] of spots(18)) if (engine.canStand(c, x * IN, y * IN)) full[engine.levelOf(engine.evalCell(c, x * IN, y * IN).chance)]++;
    const parts = [0, 1, 2, 3, 4].map(part => answer.levels({ P, step: 18, part, of: 5 }));
    assert.deepEqual(full.map((_, k) => parts.reduce((sum, p) => sum + p[k], 0)), full);
  }
});
