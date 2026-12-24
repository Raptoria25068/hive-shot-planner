/* From errors to a chance. Every error is a bell curve whose ± value covers 19 shots in 20. Each one
   moves the landing point in the opening, and the ball's path past the HIVES, by a known amount per unit. */
import { fly, STEP, LANE, board, flyTogether } from "./flight.js";
import { closestPass } from "./hive.js";

/* Chance that a normal value lands more than z spreads above its mean. */
export function tail(z) {
  const x = Math.abs(z) * Math.SQRT1_2, t = 1 / (1 + 0.5 * x);
  const e = 0.5 * t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return z >= 0 ? e : 1 - e;
}

/* The normal value with a share p of the curve below it. */
const normalAt = p => { let lo = -6, hi = 6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (tail(m) > 1 - p) lo = m; else hi = m; } return (lo + hi) / 2; };

/* Owen's T: chance that a 2-D bell curve lands past distance h and below slope a. 10-point sums for
   slopes up to 1, and its mirror rule for steeper ones. */
const GX = [0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717];
const GW = [0.2955242247147529, 0.2692667193099963, 0.2190863625159820, 0.1494513491505806, 0.0666713443086881];
function owenT(h, a) {
  if (a > 1) {
    const p = tail(h), q = tail(a * h);
    return 0.5 * (p + q) - p * q - owenT(a * h, 1 / a);
  }
  let sum = 0;
  const k = -0.5 * h * h, half = a / 2;
  for (let i = 0; i < 5; i++) {
    const x = half * (1 - GX[i]), y = half * (1 + GX[i]);
    sum += GW[i] * (Math.exp(k * (1 + x * x)) / (1 + x * x) + Math.exp(k * (1 + y * y)) / (1 + y * y));
  }
  return sum * half / (2 * Math.PI);
}

/* The polygon where a*s + b*w >= c for every [a, b, c], as [s, w] corners. */
export function clip(edges) {
  let poly = [[-9, -9], [9, -9], [9, 9], [-9, 9]];
  for (const [a, b, c] of edges) {
    const next = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
      if (dp >= 0) next.push(p);
      if (dp >= 0 !== dq >= 0) { const f = dp / (dp - dq); next.push([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]); }
    }
    poly = next;
    if (poly.length < 3) return [];
  }
  return poly;
}

/* Chance that a point spread as a 2-D bell curve around (s, w) is inside a polygon: a sum over its edges. */
export function insideChance(poly, s, w, c11, c12, c22) {
  if (poly.length < 3) return 0;
  const l11 = Math.sqrt(Math.max(c11, 1e-10)), l21 = c12 / l11, l22 = Math.sqrt(Math.max(c22 - l21 * l21, 1e-10));
  let total = 0, x0, y0;
  const n = poly.length, put = p => { x0 = (p[0] - s) / l11; y0 = (p[1] - w - l21 * x0) / l22; };
  put(poly[n - 1]);
  for (let i = 0; i < n; i++) {
    const x1 = x0, y1 = y0;
    put(poly[i]);
    const dx = x0 - x1, dy = y0 - y1, len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-12) continue;
    const cross = (x1 * y0 - x0 * y1) / len, h = Math.abs(cross);
    if (h < 1e-9) continue;
    const t1 = (x1 * dx + y1 * dy) / len, t2 = (x0 * dx + y0 * dy) / len;
    // The slice of the plane this edge covers, less the part of the curve beyond it.
    const part = t => { const a = Math.abs(t) / h, v = Math.atan(a) / (2 * Math.PI) - owenT(h, a); return t < 0 ? -v : v; };
    total += Math.sign(cross) * (part(t2) - part(t1));
  }
  return Math.min(1, Math.max(0, total));
}

/* The perturbed flights errors are built from. */
const ALONG = 0, UP = 1, VX = 2, VY = 3, DRAG = 4, LIFT = 5;
const EPS = [0.05, 0.05, 0.05, 0.05, 0.1, 0.1];

/* Every error at one spread, as { name, f: amounts of each perturbed flight, p: a shift in meters, turn: radians }. */
function errorsAt(c, S, o) {
  const e = c.err, v = o.v, out = [];
  const add = (name, f, p, turn) => out.push({ name, f, p, turn: turn || 0 });
  // Faster also means more spin, so a little more lift.
  const faster = (name, share) => share > 0 && add(name, [[ALONG, v * share], [LIFT, share * c.spinLift]]);
  if (e.hood) add("hood", [[UP, v * e.hood]]);
  if (e.head) add("heading", c.moving ? [[VX, S.vry * e.head], [VY, -S.vrx * e.head]] : [], null, e.head);
  faster("wheel", e.rpm / (v / c.vPerRpm));
  faster("ball", e.spd);
  if (e.pos) { add("spot", [], [e.pos, 0, 0]); add("spot", [], [0, e.pos, 0]); }
  if (e.field) { add("hive", [], [e.field, 0, 0]); add("hive", [], [0, e.field, 0]); add("hive", [], [0, 0, e.field]); }
  if (e.aero) { add("air", [[DRAG, e.aero]]); add("air", [[LIFT, e.aero]]); }
  if (c.moving) {
    const rx = o.L.ex - S.cx, ry = o.L.ey - S.cy;
    if (c.lead) {
      if (e.vel) { add("speed", [[VX, e.vel]]); add("speed", [[VY, e.vel]]); }
      if (e.rot) add("turn", [[VX, -ry * e.rot], [VY, rx * e.rot]]);
    }
    // Turning adds the same speed either way round, so it counts as one more spread on top of the driving.
    else if (c.speed > 1e-9 && c.om) add("turn", [[VX, -ry * c.om], [VY, rx * c.om]]);
    if (e.time && c.lead) add("release", [], [S.vrx * e.time, S.vry * e.time, 0], c.om * e.time);
  }
  return out;
}

/* What the planner can change to aim elsewhere, in the same form: speed (or the hood, if the wheel only
   has one speed), then heading. */
function movesAt(c, S, o) {
  const heading = { f: c.moving ? [[VX, S.vry], [VY, -S.vrx]] : [], turn: 1 };
  if (c.rpmFixed) return [{ f: c.hoodFixed ? [] : [[UP, 1]], turn: 0 }, heading];
  return [{ f: [[ALONG, 1], [LIFT, c.spinLift / o.v]], turn: 0 }, heading];
}

/* Works out how the landing point spreads. Adds to the shot: errors with their landing shifts,
   the spread c11, c12, c22 and the perturbed paths. */
export function spread(c, S, o) {
  const { L, tr } = o, dirs = DIRS(o);
  o.J = []; o.steps = []; o.dIns = [];
  const still = () => { o.J.push([0, 0]); o.steps.push(0); o.dIns.push([0, 0, 0, 0, 0]); };
  for (let k = 0; k < 6; k++) {
    if ((k === VX || k === VY) && !c.moving) { still(); continue; }
    if ((k === DRAG && !c.kd) || (k === LIFT && !c.km)) { still(); continue; }
    let g = null, step = 0, turned = null;
    for (const sign of [1, -1]) {
      const eps = sign * EPS[k], Lp = { ...L }, opt = { path: c.paths[k] };
      if (k < 4) { Lp.vx += eps * dirs[k][0]; Lp.vy += eps * dirs[k][1]; Lp.vz += eps * dirs[k][2]; }
      else opt[k === DRAG ? "drag" : "lift"] = 1 + eps;
      const t = fly(c, Lp, "mouth", opt);
      if (!t.crossed) continue;
      const q = planeCoords(c, t.x, t.y, t.z);
      g = [(q[0] - o.s) / eps, (q[1] - o.w) / eps]; step = eps;
      const sp = Math.sqrt(t.vx * t.vx + t.vy * t.vy + t.vz * t.vz);
      turned = insetsFor(c, [t.vx / sp, t.vy / sp, t.vz / sp]).map((v, i) => (v - o.ins[i]) / eps);
      o.reach = Math.min(o.reach ?? tr.n, t.n);
      break;
    }
    if (!g) return false;          // so close to falling short that no spread can be worked out
    o.J.push(g); o.steps.push(step); o.dIns.push(turned);
  }
  // Moving the whole path by (x, y, z) moves where it meets the opening by its part across the ball's travel.
  const d = o.d, N = c.nH, w = c.wH;
  const shift = (x, y, z) => { const k = (x * N[0] + y * N[1] + z * N[2]) / o.dn; return [x - d[0] * k, (y - d[1] * k) * w[1] + (z - d[2] * k) * w[2]]; };
  o.errors = errorsAt(c, S, o);
  let c11 = 0, c12 = 0, c22 = 0;
  // A steeper or flatter arrival also changes how much room the rim takes, along with the landing point.
  const vary = [0, 0, 0, 0, 0], with1 = [0, 0, 0, 0, 0], with2 = [0, 0, 0, 0, 0];
  const work = o.work = e => {
    let gs = 0, gw = 0;
    for (const [k, a] of e.f) { gs += a * o.J[k][0]; gw += a * o.J[k][1]; }
    const px = (e.p ? e.p[0] : 0) - e.turn * (tr.y - S.cy), py = (e.p ? e.p[1] : 0) + e.turn * (tr.x - S.cx), pz = e.p ? e.p[2] : 0;
    if (px || py || pz) { const q = shift(px, py, pz); gs += q[0]; gw += q[1]; }
    e.g = [gs, gw]; e.in = [0, 0, 0, 0, 0]; e.m = [0, 0, 0, 0, 0];
    for (let k = 0; k < 5; k++) {
      let di = 0;
      for (const [f, a] of e.f) di += a * o.dIns[f][k];
      e.in[k] = di; e.m[k] = c.edges[k][0] * gs + c.edges[k][1] * gw - di;
    }
  };
  for (const e of o.errors) {
    work(e);
    const [gs, gw] = e.g;
    c11 += gs * gs; c12 += gs * gw; c22 += gw * gw;
    for (let k = 0; k < 5; k++) { vary[k] += e.m[k] * e.m[k]; with1[k] += e.in[k] * gs; with2[k] += e.in[k] * gw; }
  }
  o.c11 = c11; o.c12 = c12; o.c22 = c22;
  const det = Math.max(c11 * c22 - c12 * c12, 1e-14);
  o.edgeSpread = vary.map(v => Math.sqrt(Math.max(v, 1e-10)));
  // The opening as this ball sees it: each edge moved in by its inset, and turned as the inset changes.
  o.edges = c.edges.map(([a, b, e], k) => {
    const ta = (with1[k] * c22 - with2[k] * c12) / det, tb = (with2[k] * c11 - with1[k] * c12) / det;
    return [a - ta, b - tb, e + o.ins[k] - ta * o.s - tb * o.w];
  });
  return true;
}

export function planeCoords(c, x, y, z) {
  const M = c.M0, w = c.wH;
  return [x - M[0], (y - M[1]) * w[1] + (z - M[2]) * w[2]];
}

/* How far each edge moves in for a ball arriving along d: its radius, seen side on. */
export function insetsFor(c, d) {
  const N = c.nH, w = c.wH, dn = d[0] * N[0] + d[1] * N[1] + d[2] * N[2], dw = d[1] * w[1] + d[2] * w[2], out = [];
  for (const E of c.edges) { const dm = E[0] * d[0] + E[1] * dw; out.push(c.r / Math.max(Math.abs(dn) / Math.hypot(dn, dm), 0.2)); }
  return out;
}

/* The ways a robot that doesn't lead its shots could be moving, as extra ball speed: driving in any
   direction, or only turning one way or the other. */
const WAYS = 24, FEW = 8;
function drifts(c, S, o) {
  if (!c.anyWay) return [[0, 0]];
  const rx = o.L.ex - S.cx, ry = o.L.ey - S.cy, n = c.dt > STEP ? FEW : WAYS;
  if (c.speed < 1e-9) return [c.om, -c.om].map(om => [-om * ry, om * rx]);
  return Array.from({ length: n }, (_, k) => [c.speed * Math.cos(2 * Math.PI * k / n), c.speed * Math.sin(2 * Math.PI * k / n)]);
}

/* Where the balls land when nothing else is off: one entry for each ball in a row and each drift.
   ds, dw: from the first ball's landing point. */
export function landings(c, S, o) {
  const J = o.J, rpm = o.v / c.vPerRpm, out = [], ways = drifts(c, S, o);
  for (const share of c.ballSpeeds(rpm)) {
    const dv = (share - 1) * o.v;
    for (const [vx, vy] of ways) out.push({ vx, vy, ds: J[ALONG][0] * dv + vx * J[VX][0] + vy * J[VY][0], dw: J[ALONG][1] * dv + vx * J[VX][1] + vy * J[VY][1] });
  }
  return out;
}

/* Drift moves the ball too far for straight lines, so each one is flown. */
function flyDrifts(c, S, o) {
  o.drift = drifts(c, S, o).map(([vx, vy]) => {
    const path = new Float64Array(c.path0.length), t = fly(c, { ...o.L, vx: o.L.vx + vx, vy: o.L.vy + vy }, "mouth", { path });
    if (!t.crossed) return null;
    const [s, w] = planeCoords(c, t.x, t.y, t.z), sp = Math.hypot(t.vx, t.vy, t.vz), d = [t.vx / sp, t.vy / sp, t.vz / sp];
    if (d[1] * c.nH[1] + d[2] * c.nH[2] > -0.12) return null;
    const ins = insetsFor(c, d);
    return { path, n: t.n, s, w, margin: c.edges.map((E, k) => E[0] * s + E[1] * w - E[2] - ins[k]) };
  });
}

const gaps = new Float64Array(5);
/* Share of balls expected to miss the opening, from the chance of missing over each edge: quick, smooth,
   and close to exact when misses are rare. Used to compare shots. most: past this, the answer is only that it's more. */
export function roughMiss(c, o, s, w, most = Infinity) {
  const E = c.edges, n = o.lands.length;
  for (let k = 0; k < 5; k++) gaps[k] = E[k][0] * s + E[k][1] * w - E[k][2] - o.ins[k] - (o.off ? o.off[k] : 0);
  let total = 0;
  for (let j = 0; j < n; j++) {
    const { ds, dw } = o.lands[j];
    let sum = 0, inside = 1;
    for (let k = 0; k < 5; k++) {
      const T = o.edges[k], z = (gaps[k] + T[0] * ds + T[1] * dw) / o.edgeSpread[k];
      if (z > 9 && sum >= 1e-6) continue;          // too rare to change `inside` at all
      const miss = tail(Math.min(z, 36));
      sum += miss; inside *= 1 - miss;
      if (sum >= 1e-6 && (total + (1 - inside)) / n > most) return Infinity;
    }
    total += sum < 1e-6 ? sum : 1 - inside;
    if (total / n > most) return Infinity;
  }
  return total / n;
}

const decks = new Map(), UNEVEN = 0.05;      // one spread of bounce and of grip from ball to ball. A guess.
const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];
/* Normal draws for one kind of error, a ball each, from a Halton sequence with its digits shuffled: spread
   out evenly over every mix of errors, so a few hundred balls count like far more random ones. */
function deck(k) {
  if (decks.has(k)) return decks.get(k);
  const base = PRIMES[k % PRIMES.length], places = Math.ceil(20 / Math.log2(base));
  let seed = 7919 + 104729 * k;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, shift = (rnd(), rnd());
  const swaps = Array.from({ length: places }, () => {
    const q = Array.from({ length: base }, (_, i) => i);
    for (let i = base - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), x = q[i]; q[i] = q[j]; q[j] = x; }
    return q;
  });
  const all = Float64Array.from({ length: 400 }, (_, i) => {
    let n = i, f = 1, u = 0;
    for (const q of swaps) { f /= base; u += f * q[n % base]; n = Math.floor(n / base); }
    return normalAt(Math.min(u + f * shift, 1 - 1e-9));
  });
  decks.set(k, all);
  return all;
}
/* Balls as they come in at the opening, with every error drawn from its bell curve `wide` times over, and the
   same every time. Every ball is flown, and each(landing, bounce, grip) is called for the ones that fit,
   until it returns false. from, count: which balls, at most 400. */
const TOGETHER = 4, lanes = new Float64Array(TOGETHER * LANE), crossed = new Uint8Array(TOGETHER);
export function arrivals(c, S, o, from, count, wide, each) {
  const rpm = o.v / c.vPerRpm, shares = c.ballSpeeds(rpm), ways = o.lands.length / shares.length, by = [];
  const decks = o.errors.map((_, k) => deck(k + 2)), bounces = deck(0), grips = deck(1), extra = { along: 0, vx: 0, vy: 0 };
  for (let i = from; i < count; i++) {
    const b = (i - from) % TOGETHER;
    if (!b) {
      const n = Math.min(TOGETHER, count - i);
      for (let j = 0; j < n; j++) {
        const at = ((i + j) * 7) % o.lands.length, l = o.lands[at];
        for (let k = 0; k < decks.length; k++) by[k] = wide * decks[k][i + j];
        extra.along = (shares[Math.floor(at / ways)] - 1) * o.v; extra.vx = l.vx; extra.vy = l.vy;
        const { L, drag, lift } = offBy(S, o, by, extra);
        board(c, lanes, j, L, drag, lift);
      }
      flyTogether(c, lanes, n, crossed);
    }
    if (!crossed[b]) continue;
    const q = b * LANE, t = { x: lanes[q], y: lanes[q + 1], z: lanes[q + 2], vx: lanes[q + 3], vy: lanes[q + 4], vz: lanes[q + 5], wx: lanes[q + 6], wy: lanes[q + 7], wz: lanes[q + 8] };
    if (!fits(c, t)) continue;
    if (each(t, Math.min(Math.max(c.cor + UNEVEN * wide * bounces[i], 0), 0.95), Math.max(c.mu + UNEVEN * wide * grips[i], 0), i) === false) return;
  }
}
/* Whether a ball at the opening's plane clears all five edges. A quick sum settles nearly all of them, and
   insetsFor has the last word on the rest. */
function fits(c, t) {
  const E = c.edges, N = c.nH, W = c.wH, M = c.M0, r = c.r, s = t.x - M[0], h = (t.y - M[1]) * W[1] + (t.z - M[2]) * W[2];
  const dn = t.vx * N[0] + t.vy * N[1] + t.vz * N[2], dw = t.vy * W[1] + t.vz * W[2];
  let close = false;
  for (let k = 0; k < 5; k++) {
    const e = E[k], room = e[0] * s + e[1] * h - e[2], dm = e[0] * t.vx + e[1] * dw, inset = r / Math.max(Math.abs(dn) / Math.sqrt(dn * dn + dm * dm), 0.2);
    if (Math.abs(room - inset) < 1e-9) close = true; else if (room < inset) return false;
  }
  if (!close) return true;
  const sp = Math.sqrt(t.vx * t.vx + t.vy * t.vy + t.vz * t.vz), ins = insetsFor(c, [t.vx / sp, t.vy / sp, t.vz / sp]);
  return E.every((e, k) => e[0] * s + e[1] * h - e[2] >= ins[k]);
}

/* Flies the shot with every error off by its amount in `by`, in spreads. extra: speed on top of that. */
const DIRS = o => {
  const ch = Math.cos(o.psi), sh = Math.sin(o.psi), ca = Math.cos(o.alpha), sa = Math.sin(o.alpha);
  return [[ca * ch, ca * sh, sa], [-sa * ch, -sa * sh, ca], [1, 0, 0], [0, 1, 0]];
};
function flyOff(c, S, o, by, path) {
  const { L, drag, lift } = offBy(S, o, by);
  return fly(c, L, "mouth", { drag, lift, path });
}
function offBy(S, o, by, extra) {
  const L = { ...o.L }, dirs = o.dirs ??= DIRS(o);
  if (extra) { L.vx += extra.along * dirs[ALONG][0] + extra.vx; L.vy += extra.along * dirs[ALONG][1] + extra.vy; L.vz += extra.along * dirs[ALONG][2]; }
  let drag = 1, lift = 1, turn = 0, px = 0, py = 0, pz = 0;
  for (let i = 0; i < o.errors.length; i++) {
    const e = o.errors[i], f = e.f;
    for (let j = 0; j < f.length; j++) {
      const k = f[j][0], x = f[j][1] * by[i];
      if (k === DRAG) drag += x; else if (k === LIFT) lift += x;
      else { L.vx += x * dirs[k][0]; L.vy += x * dirs[k][1]; L.vz += x * dirs[k][2]; }
    }
    turn += e.turn * by[i];
    if (e.p) { px += e.p[0] * by[i]; py += e.p[1] * by[i]; pz += e.p[2] * by[i]; }
  }
  if (turn) {
    const ct = Math.cos(turn), st = Math.sin(turn), rot = (x, y) => [x * ct - y * st, x * st + y * ct];
    const [ex, ey] = rot(L.ex - S.cx, L.ey - S.cy);
    L.ex = S.cx + ex; L.ey = S.cy + ey;
    [L.vx, L.vy] = rot(L.vx, L.vy); [L.wx, L.wy] = rot(L.wx, L.wy);
  }
  L.ex += px; L.ey += py; L.ez += pz;
  return { L, drag, lift };
}

/* The spreads treat every effect as a straight line. This checks each near miss with one real flight, at
   the mix of errors most likely to cause it, and returns how many spreads away the miss really is.
   z: spreads away on the straight line. push: how each error moves the margin. margin: reads it. */
function trueDistance(c, S, o, z, push, sig, margin, path) {
  for (const far of [Math.min(z, 3), Math.min(z, 3) / 2]) {
    const now = margin(flyOff(c, S, o, push.map(m => -m / sig * far), path));
    if (now === null) continue;
    const gone = z * sig - now;               // margin lost on the way there
    return gone > 0 ? Math.min(Math.max(z * sig * far / gone, z * 0.4), z * 2) : z;
  }
  return z / 2;
}

/* Chance for each landing to go through the opening. */
function throughOpening(c, S, o) {
  o.off = [0, 0, 0, 0, 0];       // how far off the straight line each edge turned out to be
  const edges = o.edges.map((E, k) => {
    const z = (c.edges[k][0] * o.s + c.edges[k][1] * o.w - c.edges[k][2] - o.ins[k]) / o.edgeSpread[k];
    if (z < 0.3 || z > 4) return E;
    const real = trueDistance(c, S, o, z, o.errors.map(e => e.m[k]), o.edgeSpread[k], t => {
      if (!t.crossed) return null;
      const [s, w] = planeCoords(c, t.x, t.y, t.z), sp = Math.hypot(t.vx, t.vy, t.vz);
      return c.edges[k][0] * s + c.edges[k][1] * w - c.edges[k][2] - insetsFor(c, [t.vx / sp, t.vy / sp, t.vz / sp])[k];
    });
    o.off[k] = (z - real) * o.edgeSpread[k];
    return [E[0], E[1], E[2] + o.off[k]];
  });
  if (c.anyWay) {
    return o.lands.map((l, i) => {
      const t = o.drift[i % o.drift.length], ds = o.J[ALONG][0], dw = o.J[ALONG][1];
      if (!t) return 0;
      const dv = (c.ballSpeeds(o.v / c.vPerRpm)[Math.floor(i / o.drift.length)] - 1) * o.v;
      const poly = clip(edges.map((E, k) => [E[0], E[1], E[0] * t.s + E[1] * t.w - t.margin[k]]));
      return insideChance(poly, t.s + ds * dv, t.w + dw * dv, o.c11, o.c12, o.c22);
    });
  }
  const poly = clip(edges);
  return o.lands.map(l => insideChance(poly, o.s + l.ds, o.w + l.dw, o.c11, o.c12, o.c22));
}

/* Finds what the ball could hit on the way: each CELL's and the frame's clearance, and how every error
   moves it. Sets o.hit, the chance of hitting anything. */
export function hitChance(c, S, o) {
  const path = c.path0, n = o.tr.n;
  o.nearby = []; o.closest = null; o.hit = 0; o.moves = movesAt(c, S, o);
  if (c.anyWay) flyDrifts(c, S, o);
  for (const [name, solid] of c.solids) {
    const at = closestPass(c, solid, path, n);
    if (!at) continue;
    const i = Math.min(at.at + Math.round(at.f), o.reach), j = 3 * i;
    const shiftAlong = (k, a) => o.steps[k] ? a * ((c.paths[k][j] - path[j]) * at.nx + (c.paths[k][j + 1] - path[j + 1]) * at.ny + (c.paths[k][j + 2] - path[j + 2]) * at.nz) / o.steps[k] : 0;
    const pushOf = e => {
      let g = e.turn * (-(path[j + 1] - S.cy) * at.nx + (path[j] - S.cx) * at.ny);
      if (e.p) g += e.p[0] * at.nx + e.p[1] * at.ny + e.p[2] * at.nz;
      for (const [k, a] of e.f) g += shiftAlong(k, a);
      return g;
    };
    const push = o.errors.map(pushOf), sig = Math.max(Math.hypot(...push), 1e-5), z = at.gap / sig;
    let gaps = null, gap = at.gap, chance;
    if (c.anyWay) {
      // Driving can't carry the ball farther than this by then. Beyond it, nothing gets near.
      const reach = (c.speed + Math.abs(c.om) * Math.hypot(c.fwd, c.lat)) * (at.at + 1) * STEP + 4 * sig;
      gaps = o.drift.map(t => t ? at.gap > reach ? at.gap : closestPass(c, solid, t.path, t.n)?.gap ?? 1 : -1);
      chance = gaps.reduce((a, g) => a + tail(g / sig), 0) / gaps.length;
    } else {
      if (z > 0.1 && z < 4) gap = sig * trueDistance(c, S, o, z, push, sig, t => closestPass(c, solid, c.spare, t.n)?.gap ?? null, c.spare);
      chance = tail(gap / sig);
    }
    if (z < 9) o.nearby.push({ d: gap, m: push, sig, gaps, chance, faster: shiftAlong(ALONG, 1), moves: o.moves.map(pushOf) });
    if (!o.closest || chance > o.closest.chance) o.closest = { what: name, gap: at.gap, chance };
  }
  o.risks = o.nearby.filter(r => r.chance > 1e-4);
  if (!o.risks.length) return;
  const clear = together(o.risks);
  o.hit = 1 - (c.anyWay ? o.drift.reduce((a, _, t) => a + clear(o.risks.map(r => r.gaps[t])), 0) / o.drift.length : clear(o.risks.map(r => r.d)));
}

/* Chance for each landing to miss everything on the way and go through the opening. One error often
   causes both kinds of miss, or clips two things at once, so they can't just be multiplied. */
export function clearAndIn(c, S, o) {
  const through = throughOpening(c, S, o);
  o.through = through.reduce((a, p) => a + p, 0) / through.length;
  if (!o.risks.length) return through;
  const E = c.edges, dv = c.ballSpeeds(o.v / c.vPerRpm).map(share => (share - 1) * o.v), ways = o.lands.length / dv.length;
  const edges = E.map((_, k) => ({ d: 0, m: o.errors.map(e => e.m[k]), sig: o.edgeSpread[k] }));
  E.forEach((q, k) => { edges[k].d = q[0] * o.s + q[1] * o.w - q[2] - o.ins[k] - o.off[k]; });
  const both = together([...o.risks, ...edges]), open = together([...edges, ...o.risks], 5);
  return through.map((p, i) => {
    if (p < 1e-4) return p;
    const t = c.anyWay ? o.drift[i % ways] : null, l = o.lands[i], faster = dv[Math.floor(i / ways)];
    const past = o.risks.map(r => (t ? r.gaps[i % ways] : r.d) + r.faster * faster);
    const room = o.edges.map((T, k) => t ? t.margin[k] + T[0] * o.J[ALONG][0] * faster + T[1] * o.J[ALONG][1] * faster : edges[k].d + T[0] * l.ds + T[1] * l.dw);
    // Both by the same sum, so its small errors cancel. The exact sum for the opening does the rest.
    const alone = open(room);
    return alone > 1e-4 ? p * Math.min(1, both([...past, ...room]) / alone) : 0;
  });
}

/* Where in the opening to aim instead, given what the ball could clip on the way there. Everything is
   treated as moving in a straight line with the aim, which only holds nearby: up to `far` meters off. */
export function betterAim(c, o, sideways, far) {
  o.moves.forEach(o.work);
  const [A, B] = o.moves, det = A.g[0] * B.g[1] - A.g[1] * B.g[0];
  if (!sideways && Math.abs(det) < 1e-9 || sideways && Math.abs(B.g[0]) < 1e-9) return null;
  const all = [...o.nearby.map(r => ({ d: r.d, m: r.m, sig: r.sig, go: r.moves, faster: r.faster })),
    ...c.edges.map((E, k) => ({ d: E[0] * o.s + E[1] * o.w - E[2] - o.ins[k] - (o.off ? o.off[k] : 0), m: o.errors.map(e => e.m[k]), sig: o.edgeSpread[k], go: [A.m[k], B.m[k]], faster: E[0] * o.J[ALONG][0] + E[1] * o.J[ALONG][1] }))];
  const chance = together(all, all.length, coarse), d = new Float64Array(all.length), balls = c.ballSpeeds(o.v / c.vPerRpm).map(share => (share - 1) * o.v);
  const at = (ds, dw) => {
    const a = sideways ? 0 : (ds * B.g[1] - dw * B.g[0]) / det, b = sideways ? ds / B.g[0] : (A.g[0] * dw - A.g[1] * ds) / det;
    let sum = 0;
    for (const dv of balls) { all.forEach((q, i) => { d[i] = q.d + a * q.go[0] + b * q.go[1] + dv * q.faster; }); sum += chance(d); }
    return sum / balls.length;
  };
  let best = [at(0, 0), 0, 0], step = 0.03;
  const look = (ds, dw) => { if (Math.abs(ds) > far || Math.abs(dw) > far) return false; const p = at(ds, dw); if (p > best[0] + 1e-6) { best = [p, ds, dw]; return true; } };
  for (const s of [-1, -0.5, 0, 0.5, 1]) for (const w of sideways ? [0] : [-0.6, 0, 0.6]) look(s * far, w * far);
  while (step > 0.004) {
    const [, ds, dw] = best;
    if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => (!b || !sideways) && look(ds + a * step, dw + b * step))) step /= 2;
  }
  return { gain: best[0] - at(0, 0), aim: [o.s + best[1], o.w + best[2]] };
}

/* Chance that several margins all stay above zero, when the same errors move them all. margins:
   [{ d: margin, m: how far one spread of each error moves it, sig }]. Returns a function of the margins.
   One direction is summed exactly and the rest over a fixed set of points, so it changes smoothly. */
const DEEP = 7;
const spreadPoints = count => {
  let root = 1.1;
  for (let i = 0; i < 60; i++) root = (1 + root) ** (1 / (DEEP + 1));
  return Array.from({ length: count }, (_, i) => Array.from({ length: DEEP }, (_, k) => -normalAt((0.5 + (i + 1) / root ** (k + 1)) % 1)));
};
const fine = spreadPoints(40), coarse = spreadPoints(10);
export function together(margins, count = margins.length, points = fine) {
  // Turn the errors so the tightest margin lies along the first direction, the next in the first two, and so on.
  const n = margins[0].m.length, axes = [], order = margins.map((_, i) => i).sort((a, b) => margins[a].d / margins[a].sig - margins[b].d / margins[b].sig);
  const first = new Float64Array(count), off = new Float64Array(count * points.length);
  for (const i of order) {
    const rest = Float64Array.from(margins[i].m), part = [];
    for (const u of axes) { let p = 0; for (let k = 0; k < n; k++) p += rest[k] * u[k]; for (let k = 0; k < n; k++) rest[k] -= p * u[k]; part.push(p); }
    let len = 0;
    for (let k = 0; k < n; k++) len += rest[k] * rest[k];
    len = Math.sqrt(len);
    if (len > 1e-3 * margins[i].sig && axes.length <= DEEP) { for (let k = 0; k < n; k++) rest[k] /= len; axes.push(rest); part.push(len); }
    if (i >= count) continue;
    first[i] = Math.abs(part[0] || 0) < 1e-9 ? 0 : part[0];
    points.forEach((y, p) => { let v = 0; for (let k = 1; k < part.length; k++) v += part[k] * y[k - 1]; off[p * count + i] = v; });
  }
  return d => {
    let total = 0;
    for (let p = 0; p < off.length; p += count) {
      let lo = -9, hi = 9, lo2 = -9, hi2 = 9;         // each point and the one opposite
      for (let i = 0; i < count; i++) {
        const a = first[i], x = d[i], y = off[p + i];
        if (a === 0) { if (x + y < 0) hi = -9; if (x - y < 0) hi2 = -9; continue; }
        const t = -(x + y) / a, u = (y - x) / a;
        if (a > 0) { if (t > lo) lo = t; if (u > lo2) lo2 = u; } else { if (t < hi) hi = t; if (u < hi2) hi2 = u; }
      }
      if (hi > lo) total += tail(lo) - tail(hi);
      if (hi2 > lo2) total += tail(lo2) - tail(hi2);
    }
    return total * count / (2 * off.length);
  };
}
