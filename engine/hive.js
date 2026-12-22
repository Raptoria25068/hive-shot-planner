/* The HIVEs as solids: where the raised opening is, how close a ball passes to everything else, and
   whether a ball that gets in stays in. SI units. */
import { IN, DEG, GRAV, HIVE, FIELD } from "./season.js";

/* The opening's five edges as [ns, nw, c], floor first; inside means ns*s + nw*w - c >= 0.
   s runs across the opening, w up it from the floor. */
function openingEdges(W, Hs, Hp) {
  const L = Math.hypot(W / 2, Hp - Hs), a = (Hp - Hs) / L, b = W / 2 / L;
  return [[0, 1, 0], [-1, 0, -W / 2], [1, 0, -W / 2], [-a, -b, -a * W / 2 - b * Hs], [a, -b, -a * W / 2 - b * Hs]];
}

export function buildHives(c, P) {
  const g = {};
  for (const k of Object.keys(HIVE)) g[k] = P[k] === undefined ? HIVE[k] : P[k];
  const lift = (P.hiveUp || 0) * IN, t = g.tilt * DEG, ct = Math.cos(t), st = Math.sin(t);
  const pz = g.pivotZ * IN + lift, a1 = g.cellGap / 2 * IN, a2 = a1 + g.cellDepth * IN;
  const drop = (pz + a2 * st - (g.mouthZ * IN + lift)) / ct;      // floor of a CELL below its arm's line
  const W = g.openW * IN, Hs = g.openShoulder * IN, Hp = Math.max(g.openPeak, g.openShoulder + 0.01) * IN;
  const mid = FIELD / 2 * IN, half = g.hiveSep / 2 * IN, tube = g.tubeR * IN;
  const pent = [[-W / 2, 0], [W / 2, 0], [W / 2, Hs], [0, Hp], [-W / 2, Hs]];
  Object.assign(c, { W, Hs, Hp, pent, edges: openingEdges(W, Hs, Hp), kr: (W / 2) / Math.hypot(W / 2, Hp - Hs), rim: g.rim * IN });
  const mine = P.raised === "far" ? 1 : -1, other = P.otherRaised === "same" ? mine : -mine;
  c.cells = []; c.bars = [];
  for (const [hive, x] of [["red", mid - half], ["blue", mid + half]]) {
    const own = hive === P.hive, sig = own ? mine : other;
    const w = [0, -sig * st, ct], up = [0, sig * ct, st], down = [0, -sig * ct, -st], hub = g.hubR * IN;
    for (const [u, raised] of [[up, true], [down, false]]) {
      const cell = { hive, raised, target: own && raised, own, px: x, py: mid, pz, u, w, a1, a2, drop };
      c.cells.push(cell);
      const under = a => [x, mid + a * u[1] - (drop + hub) * w[1], pz + a * u[2] - (drop + hub) * w[2]];
      c.bars.push([...under(a1), ...under(a2), hub]);
      if (cell.target) {
        c.tq = cell; c.sig = sig; c.sH = [1, 0, 0]; c.wH = w; c.nH = up;
        c.M0 = [x + a2 * up[0] - drop * w[0], mid + a2 * up[1] - drop * w[1], pz + a2 * up[2] - drop * w[2]];
      }
    }
    // The arm between the CELLS, then the frame's two legs on this side.
    c.bars.push([x, mid + a1 * down[1], pz + a1 * down[2], x, mid + a1 * up[1], pz + a1 * up[2], tube]);
    const foot = mid + Math.sign(x - mid) * g.frameW / 2 * IN, fd = g.frameD / 2 * IN;
    for (const s of [-1, 1]) c.bars.push([foot, mid + s * fd, 0, x, mid, pz, tube]);
  }
  c.bars.push([mid - half, mid, g.crossbarZ * IN + lift, mid + half, mid, g.crossbarZ * IN + lift, tube]);
  c.tubes = c.bars.map(([x, y, z, x2, y2, z2, r]) => { const len = Math.hypot(x2 - x, y2 - y, z2 - z); return { x, y, z, ux: (x2 - x) / len, uy: (y2 - y) / len, uz: (z2 - z) / len, len, r }; });
}

/* Direction from the nearest surface to the point last measured. */
export const near = { x: 0, y: 0, z: 0 };

/* Distance from a point to a CELL's outside, negative inside it. */
function cellDistance(c, q, x, y, z) {
  const rx = x - q.px, ry = y - q.py, rz = z - q.pz;
  const a = ry * q.u[1] + rz * q.u[2], h = ry * q.w[1] + rz * q.w[2] + q.drop, s = rx;
  const along = a > q.a2 ? a - q.a2 : a < q.a1 ? a - q.a1 : 0;      // signed, past either end
  const P = c.pent, E = c.edges;
  let inside = true, best = Infinity, bs = 0, bh = 0, dep = -Infinity, de = 0;
  for (let e = 0; e < 5; e++) { const d = -(E[e][0] * s + E[e][1] * h - E[e][2]); if (d > 0) inside = false; if (d > dep) { dep = d; de = e; } }
  if (inside) { best = -dep; bs = -E[de][0]; bh = -E[de][1]; }
  else {
    for (let e = 0; e < 5; e++) {
      const p = P[e], n = P[(e + 1) % 5], ds = n[0] - p[0], dh = n[1] - p[1];
      let u = ((s - p[0]) * ds + (h - p[1]) * dh) / (ds * ds + dh * dh); u = u < 0 ? 0 : u > 1 ? 1 : u;
      const es = s - p[0] - u * ds, eh = h - p[1] - u * dh, d = es * es + eh * eh;
      if (d < best) { best = d; bs = es; bh = eh; }
    }
    best = Math.sqrt(best); bs /= best || 1; bh /= best || 1;
  }
  let d2 = inside ? -best : best;
  d2 -= c.rim;
  let ns = bs, nh = bh, na = 0, dist = d2;
  if (along !== 0) {
    // In front of the target's opening only the rim is solid, not the hole.
    const hole = q.target && inside && along > 0, m = hole ? best : Math.max(d2, 0);
    if (hole) { bs = -bs; bh = -bh; }
    const D = Math.sqrt(m * m + along * along);
    na = along / D; ns = bs * m / D; nh = bh * m / D; dist = D;
  } else if (inside) {
    const back = q.a1 - a, front = a - q.a2, end = Math.max(back, front);
    if (end > d2) { dist = end; ns = nh = 0; na = back > front ? -1 : 1; }
  }
  near.x = ns; near.y = na * q.u[1] + nh * q.w[1]; near.z = na * q.u[2] + nh * q.w[2];
  return dist;
}
/* The same for the closest of several round tubes with flat ends. */
function tubeDistance(tubes, x, y, z) {
  let best = Infinity, of = null, way = 0;
  for (const b of tubes) {
    const px = x - b.x, py = y - b.y, pz = z - b.z, a = px * b.ux + py * b.uy + pz * b.uz;
    const side = Math.sqrt(Math.max(px * px + py * py + pz * pz - a * a, 0)) - b.r, past = a > b.len ? a - b.len : a < 0 ? a : 0;
    const D = past ? Math.sqrt((side > 0 ? side * side : 0) + past * past) : side;
    if (D < best) { best = D; of = b; way = a; }
  }
  const px = x - of.x - way * of.ux, py = y - of.y - way * of.uy, pz = z - of.z - way * of.uz, d = Math.sqrt(px * px + py * py + pz * pz) || 1e-9;
  const past = way > of.len ? way - of.len : way < 0 ? way : 0, k = (past ? Math.max(d - of.r, 0) / best : 1) / d, e = past / (best || 1);
  near.x = px * k + of.ux * e; near.y = py * k + of.uy * e; near.z = pz * k + of.uz * e;
  return best;
}

/* The ball's closest pass to one solid along a recorded path of n steps, less its radius: below zero is
   a hit. Steps too far away to matter are skipped. A ball coming in at the target's opening doesn't
   count here, since the rim is judged on its own. One on its way up past the front does. Returns { gap, at (step), f, nx, ny, nz } or null. */
export function closestPass(c, solid, path, n) {
  const cell = solid.u ? solid : null, measure = (x, y, z) => cell ? cellDistance(c, cell, x, y, z) : tubeDistance(solid, x, y, z);
  let best = null, gap = Infinity, free = 0;
  for (let i = 0; i < n; i++) {
    const j = 3 * i, x = path[j], y = path[j + 1], z = path[j + 2], dx = path[j + 3] - x, dy = path[j + 4] - y, dz = path[j + 5] - z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (free > len) { free -= len; continue; }
    const parts = Math.max(1, Math.ceil(len / (c.r / 3))), coming = cell && cell.target && dy * cell.u[1] + dz * cell.u[2] <= 0;
    for (let k = i === 0 ? 0 : 1; k <= parts; k++) {
      const f = k / parts, qx = x + f * dx, qy = y + f * dy, qz = z + f * dz;
      const d = measure(qx, qy, qz) - c.r;
      const front = coming && (qy - cell.py) * cell.u[1] + (qz - cell.pz) * cell.u[2] >= cell.a2 - 1e-9;
      if (!front && d < gap) { gap = d; best = { gap, at: i, f, nx: near.x, ny: near.y, nz: near.z }; }
      if (d - Math.min(gap, d) > len) { free = d - gap - (1 - f) * len; break; }
    }
  }
  return best;
}

/* Bounces around inside the raised CELL until the ball settles or climbs back out of the opening.
   Each hit keeps `e` of its speed into the panel and `along` of its speed along it. */
export function capture(c, tr, e, along, wantTrace) {
  const q = c.tq, R = c.r, E = c.edges, u = q.u, w = q.w, dt = 0.001, HIT = 0.25;
  const ry = tr.y - q.py, rz = tr.z - q.pz;
  let s = tr.x - q.px, a = ry * u[1] + rz * u[2], h = ry * w[1] + rz * w[2] + q.drop;
  let vs = tr.vx, va = tr.vy * u[1] + tr.vz * u[2], vh = tr.vy * w[1] + tr.vz * w[2];
  const ga = -GRAV * u[2], gh = -GRAV * w[2], back = q.a1 + R, trace = wantTrace ? [] : null;
  const note = t => trace && trace.push({ t, sp: Math.sqrt(vs * vs + va * va + vh * vh), z: q.pz + a * u[2] + (h - q.drop) * w[2], x: q.px + s, y: q.py + a * u[1] + (h - q.drop) * w[1] });
  let bounces = 0, still = 0;
  // Along the floor is the lowest way out. A ball without the energy to climb it is in for good.
  const out = -((q.a2 + R) * ga + R * gh);
  note(0);
  for (let t = dt; t < 2.5; t += dt) {
    va += ga * dt; vh += gh * dt; s += vs * dt; a += va * dt; h += vh * dt;
    for (let k = 0; k < 5; k++) {
      const n0 = E[k][0], n1 = E[k][1], pen = n0 * s + n1 * h - E[k][2] - R;
      if (pen >= 0) continue;
      s -= pen * n0; h -= pen * n1;
      const vn = n0 * vs + n1 * vh;
      if (vn >= 0) continue;
      const hit = -vn > HIT, keep = hit ? along : 1;     // a resting ball rolls freely
      vs = keep * (vs - vn * n0) - e * vn * n0; vh = keep * (vh - vn * n1) - e * vn * n1;
      if (hit) { bounces++; va *= along; }
    }
    if (a < back) {
      a = back;
      if (va < 0) { if (-va > HIT) { bounces++; vs *= along; vh *= along; } va = -e * va; }
    }
    note(t);
    if (!trace && (vs * vs + va * va + vh * vh) / 2 - a * ga - h * gh < out) return { captured: true, bounces, t, trace };
    if (a > q.a2 + R) return { captured: false, bounces, t, trace };
    still = vs * vs + va * va + vh * vh < 0.04 ? still + 1 : 0;
    if (still > 60) return { captured: true, bounces, t, trace };
  }
  return { captured: true, bounces, t: 2.5, trace };
}
