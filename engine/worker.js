/* Answers the page's questions off its main thread. Every reply carries the id it was asked with. */
import { IN } from "./season.js";
import { buildCtx, evalCell, canStand, gridPts, levelOf } from "./solve.js";
import { spotDetail, insideTrace, biggestError } from "./detail.js";
import { calibrate } from "./fit.js";

export const CELL = 8;   // numbers per spot: chance, hood, rpm, seconds, heading, balls in, error, why
export const ERRORS = ["hood", "heading", "wheel", "ball", "spot", "hive", "air", "speed", "turn", "release"];
export const WHYS = ["", "keepout", "close", "flat", "fast", "slow", "short", "edge", "blocked", "bounce", "fixed", "spread"];

const kept = new Map();
function ctx(P) {
  const key = JSON.stringify(P);
  let c = kept.get(key);
  if (!c) { if (kept.size > 11) kept.delete(kept.keys().next().value); kept.set(key, c = buildCtx(P)); }
  return c;
}

const answer = {
  /* pts: x, y pairs in inches. Spots a robot can't stand on are worked out too, for clean edges. */
  map({ P, pts }) {
    const c = ctx(P), n = pts.length / 2, out = new Float32Array(n * CELL);
    for (let i = 0; i < n; i++) {
      const r = evalCell(c, pts[2 * i] * IN, pts[2 * i + 1] * IN, true), b = r.best, o = i * CELL;
      out[o] = r.chance;
      out[o + 7] = WHYS.indexOf(r.why ?? "");
      if (!b) { out.fill(NaN, o + 1, o + 5); out[o + 5] = 0; out[o + 6] = -1; continue; }
      out[o + 1] = b.deg; out[o + 2] = b.v / c.vPerRpm; out[o + 3] = b.tr.t; out[o + 4] = b.psi;
      out[o + 5] = r.chance * c.balls; out[o + 6] = ERRORS.indexOf(biggestError(c, b));
    }
    return out;
  },
  spot: ({ P, x, y, quick }) => spotDetail(ctx(P), x, y, { quick }),
  inside: ({ P, x, y }) => insideTrace(ctx(P), x, y),
  /* Share of the field at each level, and the chance at one spot, for one value of a setting. */
  tryValue({ P, x, y, step }) {
    const c = buildCtx(P), xs = gridPts(P.robotSize, step), at = [0, 0, 0, 0];
    let n = 0;
    for (const gy of xs) for (const gx of xs) {
      if (!canStand(c, gx * IN, gy * IN)) continue;
      n++; at[levelOf(evalCell(c, gx * IN, gy * IN).chance)]++;
    }
    const r = evalCell(c, x * IN, y * IN);
    return { cover: at.map(k => k / n), chance: r.chance };
  },
  fit: ({ P, shots, keys }) => calibrate(P, shots, keys),
};

if (typeof self !== "undefined" && typeof window === "undefined" && typeof self.postMessage === "function") {
  self.onmessage = ({ data: m }) => {
    try {
      const out = answer[m.type](m);
      self.postMessage({ id: m.id, out }, out instanceof Float32Array ? [out.buffer] : []);
    } catch (err) {
      self.postMessage({ id: m.id, error: String(err && err.stack || err) });
    }
  };
}
export { answer };
