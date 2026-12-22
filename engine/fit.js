/* Fits the shooter and the air to measured test shots. */
import { IN, DEG } from "./season.js";
import { launch, fly } from "./flight.js";
import { ballCtx } from "./solve.js";

/* What one test shot should measure, in inches: how far along the floor the ball first touches down, or
   how high its center is at a wall shot.dist away. Both from where the ball leaves the shooter. */
function predict(c, offset, shot) {
  const S = { cx: 0, cy: 0, vrx: 0, vry: 0, om: 0 }, L = launch(c, S, (shot.hood + offset) * DEG, shot.rpm * c.vPerRpm, 0, false);
  if (shot.kind === "floor") return fly(c, L, "floor").s / IN;
  return fly(c, L, "reach", { D: shot.dist * IN, dhx: 1, dhy: 0 }).z / IN;
}
export const predictShot = (P, shot) => predict(ballCtx({ ...P, exitFwd: 0, exitLat: 0 }), P.hoodOffset || 0, shot);

export const FIT_RANGE = { eff: [30, 100], cd: [0.15, 1.2], lift: [0, 2], hoodOffset: [-10, 10] };

/* Nelder-Mead on values scaled to 0-1, started over twice from its best so far. */
function lowest(f, start, step, rounds) {
  const n = start.length;
  let best = start.slice(), low = f(best);
  for (let round = 0; round < 3; round++, step *= 0.4) {
    let S = [best.slice(), ...best.map((_, i) => { const p = best.slice(); p[i] += p[i] + step > 1 ? -step : step; return p; })], F = S.map(f);
    for (let it = 0; it < rounds; it++) {
      const order = F.map((_, i) => i).sort((a, b) => F[a] - F[b]);
      S = order.map(i => S[i]); F = order.map(i => F[i]);
      if (F[n] - F[0] < 1e-10) break;
      const mid = best.map((_, j) => S.slice(0, n).reduce((a, p) => a + p[j], 0) / n), at = k => mid.map((v, j) => v + k * (S[n][j] - v));
      const set = (p, v) => { S[n] = p; F[n] = v; };
      const r = at(-1), fr = f(r);
      if (fr < F[0]) { const e = at(-2), fe = f(e); fe < fr ? set(e, fe) : set(r, fr); }
      else if (fr < F[n - 1]) set(r, fr);
      else {
        const k = at(fr < F[n] ? -0.5 : 0.5), fk = f(k);
        if (fk < Math.min(fr, F[n])) set(k, fk);
        else for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => (S[0][j] + v) / 2); F[i] = f(S[i]); }
      }
    }
    const i = F.indexOf(Math.min(...F));
    if (F[i] < low) { best = S[i].slice(); low = F[i]; }
  }
  return best;
}

/* shots: { hood, rpm, kind: "floor" | "wall", dist, measured }, in degrees, rpm and inches. keys: which
   of FIT_RANGE to fit. Returns the values, each shot's predicted less measured, and their RMS. */
export function calibrate(P, shots, keys) {
  const lo = keys.map(k => FIT_RANGE[k][0]), span = keys.map((k, i) => FIT_RANGE[k][1] - lo[i]);
  const values = u => { const Q = { ...P, exitFwd: 0, exitLat: 0 }; keys.forEach((k, i) => { Q[k] = lo[i] + Math.min(Math.max(u[i], 0), 1) * span[i]; }); return Q; };
  const misses = Q => { const c = ballCtx(Q); return shots.map(s => predict(c, Q.hoodOffset || 0, s) - s.measured); };
  const cost = u => misses(values(u)).reduce((a, d) => a + d * d, 0) + u.reduce((a, x) => a + 1e4 * Math.max(0, -x, x - 1), 0);
  const Q = values(lowest(cost, keys.map((k, i) => Math.min(Math.max(((P[k] ?? 0) - lo[i]) / span[i], 0), 1)), 0.2, 300));
  const residuals = misses(Q);
  return { values: Object.fromEntries(keys.map(k => [k, Q[k]])), residuals, rms: Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / Math.max(shots.length, 1)) };
}
