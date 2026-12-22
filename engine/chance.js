/* From errors to a chance. Every error is a bell curve whose ± value covers 19 shots in 20. Each one
   moves the landing point in the opening, and the ball's path past the HIVES, by a known amount per unit. */
import { launch, fly } from "./flight.js";
import { closestPass } from "./hive.js";

/* Chance that a normal value lands more than z spreads above its mean. */
export function tail(z) {
  const x = Math.abs(z) * Math.SQRT1_2, t = 1 / (1 + 0.5 * x);
  const e = 0.5 * t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return z >= 0 ? e : 1 - e;
}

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
    if (e.time && c.lead) add("release", [], [S.vrx * e.time, S.vry * e.time, 0], c.om * e.time);
  }
  return out;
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
  for (const e of o.errors) {
    let gs = 0, gw = 0;
    for (const [k, a] of e.f) { gs += a * o.J[k][0]; gw += a * o.J[k][1]; }
    const px = (e.p ? e.p[0] : 0) - e.turn * (tr.y - S.cy), py = (e.p ? e.p[1] : 0) + e.turn * (tr.x - S.cx), pz = e.p ? e.p[2] : 0;
    if (px || py || pz) { const q = shift(px, py, pz); gs += q[0]; gw += q[1]; }
    e.g = [gs, gw];
    c11 += gs * gs; c12 += gs * gw; c22 += gw * gw;
    for (let k = 0; k < 5; k++) {
      let di = 0;
      for (const [f, a] of e.f) di += a * o.dIns[f][k];
      const m = c.edges[k][0] * gs + c.edges[k][1] * gw - di;
      (e.m ||= [])[k] = m;
      vary[k] += m * m; with1[k] += di * gs; with2[k] += di * gw;
    }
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

/* Twelve ways a robot that doesn't lead its shots could be moving, as extra ball speed. */
function drifts(c, S, o) {
  if (!c.anyWay) return [[0, 0]];
  const rx = o.L.ex - S.cx, ry = o.L.ey - S.cy;
  return Array.from({ length: 12 }, (_, k) => {
    const a = Math.PI * k / 6, om = k % 2 ? c.om : -c.om;
    return [c.speed * Math.cos(a) - om * ry, c.speed * Math.sin(a) + om * rx];
  });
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

/* Share of balls expected to miss the opening, as a sum over its edges: quick, smooth, and close to
   exact when misses are rare. Used to compare shots. */
export function roughMiss(c, o, s, w) {
  const E = c.edges, n = o.lands.length;
  let sum = 0;
  for (let k = 0; k < 5; k++) {
    const T = o.edges[k], sig = o.edgeSpread[k], gap = E[k][0] * s + E[k][1] * w - E[k][2] - o.ins[k] - (o.off ? o.off[k] : 0);
    for (let j = 0; j < n; j++) sum += tail(Math.min((gap + T[0] * o.lands[j].ds + T[1] * o.lands[j].dw) / sig, 36));
  }
  return sum / n;
}

/* Flies the shot with every error off by its amount in `by`, in spreads. */
const DIRS = o => {
  const ch = Math.cos(o.psi), sh = Math.sin(o.psi), ca = Math.cos(o.alpha), sa = Math.sin(o.alpha);
  return [[ca * ch, ca * sh, sa], [-sa * ch, -sa * sh, ca], [1, 0, 0], [0, 1, 0]];
};
function flyOff(c, S, o, by, path) {
  const L = { ...o.L }, dirs = DIRS(o);
  let drag = 1, lift = 1, turn = 0, px = 0, py = 0, pz = 0;
  o.errors.forEach((e, i) => {
    for (const [k, a] of e.f) {
      const x = a * by[i];
      if (k === DRAG) drag += x; else if (k === LIFT) lift += x;
      else { L.vx += x * dirs[k][0]; L.vy += x * dirs[k][1]; L.vz += x * dirs[k][2]; }
    }
    turn += e.turn * by[i];
    if (e.p) { px += e.p[0] * by[i]; py += e.p[1] * by[i]; pz += e.p[2] * by[i]; }
  });
  if (turn) {
    const ct = Math.cos(turn), st = Math.sin(turn), rot = (x, y) => [x * ct - y * st, x * st + y * ct];
    const [ex, ey] = rot(L.ex - S.cx, L.ey - S.cy);
    L.ex = S.cx + ex; L.ey = S.cy + ey;
    [L.vx, L.vy] = rot(L.vx, L.vy); [L.wx, L.wy] = rot(L.wx, L.wy);
  }
  L.ex += px; L.ey += py; L.ez += pz;
  return fly(c, L, "mouth", { drag, lift, path });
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
export function throughOpening(c, S, o) {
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

/* Chance of hitting a CELL or the frame on the way, from the closest pass and how much it varies. */
export function hitChance(c, S, o) {
  const path = c.path0, n = o.tr.n;
  let clear = 1;
  o.closest = null;
  if (c.anyWay) flyDrifts(c, S, o);
  for (const [name, solid] of c.solids) {
    const at = closestPass(c, solid, path, n);
    if (!at) continue;
    const i = Math.min(at.at + Math.round(at.f), o.reach), j = 3 * i;
    const shiftAlong = (k, a) => a * ((c.paths[k][j] - path[j]) * at.nx + (c.paths[k][j + 1] - path[j + 1]) * at.ny + (c.paths[k][j + 2] - path[j + 2]) * at.nz) / o.steps[k];
    let v = 0;
    const push = o.errors.map(e => {
      let g = e.turn * (-(path[j + 1] - S.cy) * at.nx + (path[j] - S.cx) * at.ny);
      if (e.p) g += e.p[0] * at.nx + e.p[1] * at.ny + e.p[2] * at.nz;
      for (const [k, a] of e.f) if (o.steps[k]) g += shiftAlong(k, a);
      v += g * g;
      return g;
    });
    const sig = Math.sqrt(Math.max(v, 1e-10));
    const z = at.gap / sig;
    let gap = at.gap, hit = 0;
    if (c.anyWay) for (const t of o.drift) hit += t ? tail((closestPass(c, solid, t.path, t.n)?.gap ?? 1) / sig) / o.drift.length : 0;
    else if (z > 0.1 && z < 4) gap = sig * trueDistance(c, S, o, z, push, sig, t => closestPass(c, solid, c.spare, t.n)?.gap ?? null, c.spare);
    if (!c.anyWay) hit = tail(gap / sig);
    clear *= 1 - hit;
    if (!o.closest || hit > o.closest.chance) o.closest = { what: name, gap: at.gap, chance: hit };
    if (clear < 0.01) break;
  }
  return 1 - clear;
}
