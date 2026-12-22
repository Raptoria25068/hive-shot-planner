/* Answers the page's questions off its main thread. Every reply carries the id it was asked with. */
import { IN } from "./season.js";
import { buildCtx, evalCell, canStand, gridPts, levelOf } from "./solve.js";
import { spotDetail, insideTrace, biggestError } from "./detail.js";
import { calibrate } from "./fit.js";
import { AT, ERRORS, PER, WHYS } from "./table.js";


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
    const c = ctx(P), n = pts.length / 2, out = new Float32Array(n * PER);
    for (let i = 0; i < n; i++) {
      const r = evalCell(c, pts[2 * i] * IN, pts[2 * i + 1] * IN, true), b = r.best;
      out.set([r.chance, b ? b.deg : NaN, b ? b.v / c.vPerRpm : NaN, b ? b.tr.t : NaN, b ? b.psi : NaN,
        b ? ERRORS.indexOf(biggestError(c, b)) : -1, WHYS.indexOf(r.why ?? "")], i * PER);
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
