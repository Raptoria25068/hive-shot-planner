/* Answers the page's questions off its main thread. Every reply carries the id it was asked with. */
import { IN } from "./season.js";
import { buildCtx, evalCell, canStand, gridPts, levelOf } from "./solve.js";
import { spotDetail, biggestError } from "./detail.js";
import { rowOf } from "./tumble.js";
import { calibrate } from "./fit.js";
import { ERRORS, PER, WHYS } from "./table.js";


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
  spot: ({ P, x, y }) => spotDetail(ctx(P), x, y),
  row: ({ P, x, y }) => rowOf(ctx(P), x, y),
  /* How many spots of a grid over the field are at each level, for every `of`th spot from `part` on. */
  levels({ P, step, part, of }) {
    const c = ctx(P), xs = gridPts(P.robotSize, step), at = [0, 0, 0, 0];
    let n = 0;
    for (const gy of xs) for (const gx of xs) if (canStand(c, gx * IN, gy * IN) && n++ % of === part) at[levelOf(evalCell(c, gx * IN, gy * IN, false, true).chance)]++;
    return at;
  },
  chance: ({ P, x, y }) => evalCell(ctx(P), x * IN, y * IN).chance,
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
