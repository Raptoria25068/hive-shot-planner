/* A second, slower model of the same shot, to check the engine against. It shares no code with it:
   geometry comes straight from the manual's figures, flight is RK4 in small steps, the ball rolling
   through the hood is simulated, and errors are drawn at random instead of worked out.
   Units: meters, seconds, kilograms, radians. */
const IN = 0.0254, G = 9.80665, D2R = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const len = a => Math.sqrt(dot(a, a));

/* Manual Section 9 (TU06), inches: Figures 9-8 to 9-11. */
export const MANUAL = {
  pivotZ: 43.95, tiltDeg: 30, hiveLength: 42.91, gap: 18.84, openingBottomZ: 53.5, openingTopZ: 65.6,
  openingWidth: 20, shoulder: 7.61, peak: 14, centerToCenter: 25.5, frameWidth: 49.46, frameDepth: 38.95, field: 144,
};

/* The four CELLS as convex solids: outward face normals and a point on each face.
   side +1 is the far side of the field, -1 the audience's. */
export function hives({ hive, raised, otherRaised }, M = MANUAL) {
  const out = [];
  for (const name of ["red", "blue"]) {
    const mine = name === hive;
    const far = raised === "far" ? 1 : -1;
    const upSide = mine ? far : (otherRaised === "same" ? far : -far);
    const pivot = [(M.field / 2 + (name === "red" ? -1 : 1) * M.centerToCenter / 2) * IN, M.field / 2 * IN, M.pivotZ * IN];
    const t = M.tiltDeg * D2R;
    const along = [0, upSide * Math.cos(t), Math.sin(t)];   // from the pivot out to the raised CELL
    const up = [0, -upSide * Math.sin(t), Math.cos(t)];     // from a CELL's floor to its peak
    // The floor sits where the raised opening's bottom edge is 53.5 in up.
    const floor = ((M.openingBottomZ - M.pivotZ) * IN - (M.hiveLength / 2) * IN * Math.sin(t)) / Math.cos(t);
    for (const s of [1, -1]) {
      const at = (a, x, h) => add(add(add(pivot, along, s * a * IN), [1, 0, 0], x * IN), up, floor + h * IN);
      const inner = M.gap / 2, outer = M.hiveLength / 2, w = M.openingWidth / 2;
      const roofDir = [w, M.peak - M.shoulder], L = Math.hypot(...roofDir);
      const roofN = side => add([side * roofDir[1] / L, 0, 0], up, roofDir[0] / L);
      const corners = [[-w, 0], [w, 0], [w, M.shoulder], [0, M.peak], [-w, M.shoulder]].map(([x, h]) => at(outer, x, h));
      out.push({
        corners, rim: [corners[0], corners[1], corners[0], corners[3], corners[3]],   // a point on each rim edge, in face order
        hive: name, target: mine && s === 1, raised: s === 1, up, along, out: add([0, 0, 0], along, s),
        faces: [
          { n: add([0, 0, 0], up, -1), p: at(inner, 0, 0), name: "floor" },
          { n: [1, 0, 0], p: at(inner, w, 0), name: "right" },
          { n: [-1, 0, 0], p: at(inner, -w, 0), name: "left" },
          { n: roofN(1), p: at(inner, 0, M.peak), name: "roof right" },
          { n: roofN(-1), p: at(inner, 0, M.peak), name: "roof left" },
          { n: add([0, 0, 0], along, -s), p: at(inner, 0, 0), name: "back" },
          { n: add([0, 0, 0], along, s), p: at(outer, 0, 0), name: "mouth" },
        ],
      });
    }
  }
  return out;
}

/* The arms, the tubes under the CELLS and the frame as [from, to, radius]. Tube sizes and the crossbar's
   height are read off the figures. */
export function frame({ hive, raised, otherRaised }, M = MANUAL) {
  const mid = M.field / 2, out = [], P = (x, y, z) => [x * IN, y * IN, z * IN], tube = 0.75 * IN;
  for (const [name, k] of [["red", -1], ["blue", 1]]) {
    const far = raised === "far" ? 1 : -1, up = name === hive || otherRaised === "same" ? far : -far;
    const x = mid + k * M.centerToCenter / 2, y = up * M.gap / 2 * Math.cos(M.tiltDeg * D2R), z = M.gap / 2 * Math.sin(M.tiltDeg * D2R);
    out.push([P(x, mid - y, M.pivotZ - z), P(x, mid + y, M.pivotZ + z), tube]);
    // Each CELL's hub reaches 1.6 in below its floor (Figure 9-11), so its lowest point is 30.6 in up (Figure 9-10).
    const t = M.tiltDeg * D2R, below = 0.8 - (M.openingBottomZ - M.pivotZ - M.hiveLength / 2 * Math.sin(t)) / Math.cos(t);
    for (const s of [-1, 1]) {
      const at = a => P(x, mid + up * (s * a * Math.cos(t) + below * Math.sin(t)), M.pivotZ + s * a * Math.sin(t) - below * Math.cos(t));
      out.push([at(M.gap / 2), at(M.hiveLength / 2), 0.8 * IN]);
    }
    for (const s of [-1, 1]) out.push([P(mid + k * M.frameWidth / 2, mid + s * M.frameDepth / 2, 0), P(x, mid, M.pivotZ), tube]);
  }
  out.push([P(mid - M.centerToCenter / 2, mid, 40), P(mid + M.centerToCenter / 2, mid, 40), tube]);
  return out;
}

const depth = (cell, q) => Math.max(...cell.faces.map(f => dot(add(q, f.p, -1), f.n)));   // < 0 inside

/* True distance from a point outside to a CELL, by Dykstra's projections: the plane distance above
   cuts corners short. The rim stands out sideways only: 42.91 in is the whole HIVE, end to end. */
function distance(cell, q, rim) {
  let x = q;
  const fix = cell.faces.map(() => [0, 0, 0]);
  for (let round = 0; round < 60; round++) {
    const was = x;
    cell.faces.forEach((f, i) => {
      const y = add(x, fix[i]), d = Math.max(0, dot(add(y, f.p, -1), f.n)), next = add(y, f.n, -d);
      fix[i] = add(y, next, -1); x = next;
    });
    if (len(add(x, was, -1)) < 1e-6) break;
  }
  const off = add(q, x, -1), end = dot(off, cell.along), side = len(add(off, cell.along, -end));
  return Math.hypot(end, Math.max(0, side - rim));
}
/* Whether a ball in front of the target's opening touches its rim. The hole itself is free. */
function onRim(cell, q, r, rim) {
  const mouth = cell.faces.find(f => f.name === "mouth"), out = dot(add(q, mouth.p, -1), mouth.n), flat = add(q, mouth.n, -out);
  if (cell.faces.slice(0, 5).some(f => dot(add(flat, f.p, -1), f.n) > 0)) return touches(cell, q, r, rim);
  return cell.corners.some((a, i) => {
    const d = add(cell.corners[(i + 1) % 5], a, -1), u = Math.min(1, Math.max(0, dot(add(q, a, -1), d) / dot(d, d)));
    return len(add(q, add(a, d, u), -1)) < r;
  });
}
const touches = (cell, q, r, rim) => { const d = depth(cell, q); return d < r + rim && (d < 0 || distance(cell, q, rim) < r); };

/* Whether a ball touches a round tube with flat ends. */
function onBar([a, z, rad], q, r) {
  const axis = add(z, a, -1), L = len(axis), n = axis.map(v => v / L), u = dot(add(q, a, -1), n);
  const side = len(add(add(q, a, -1), n, -u));
  return Math.hypot(Math.max(0, -u, u - L), Math.max(0, side - rad)) < r;
}

/* Acceleration of a spinning ball. Lift coefficient 1 / (2 + v / (r w)), side on to the spin. */
function accel(b, v, spin) {
  const s = len(v), k = 0.5 * b.rho * Math.PI * b.r * b.r / b.m;
  let a = add([0, 0, -G], v, -k * b.cd * s);
  const w = len(spin);
  if (w > 1e-9 && b.lift > 0 && s > 1e-9) {
    const cl = b.lift / (2 + s / (b.r * w));
    a = add(a, cross(spin, v), k * cl * s / w);
  }
  return a;
}
export function step(b, p, v, spin, h) {
  const k1 = accel(b, v, spin), v2 = add(v, k1, h / 2), k2 = accel(b, v2, spin), v3 = add(v, k2, h / 2), k3 = accel(b, v3, spin), v4 = add(v, k3, h), k4 = accel(b, v4, spin);
  return [
    [0, 1, 2].map(i => p[i] + h / 6 * (v[i] + 2 * v2[i] + 2 * v3[i] + v4[i])),
    [0, 1, 2].map(i => v[i] + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])),
  ];
}

/* One ball rolling between a spinning wheel and a fixed hood (or a second wheel turning at `top`
   times the first one's rim speed), by Coulomb friction at both contacts, in 1 µs steps, until it
   grips both. The wheel starts at `omega` and coasts. Returns the ball's and the wheel's end state. */
export function throughHood({ m, r, R, I, omega, top = 0, squeezeN = 400, mu = 0.6 }) {
  const Ib = 2 / 3 * m * r * r, h = 1e-6, F = mu * squeezeN;
  let v = 0, w = 0, W = omega;       // w > 0 is backspin
  for (let i = 0; i < 4e5; i++) {
    const slipWheel = W * R - (v + w * r), slipHood = top * W * R - (v - w * r);
    // Friction acts against slip and fades to a grip once slip is tiny.
    const fw = F * Math.tanh(slipWheel / 0.02), fh = F * Math.tanh(slipHood / 0.02);
    v += h * (fw + fh) / m; w += h * (fw - fh) * r / Ib; W -= h * (fw + top * fh) * R / I;
    if (Math.abs(slipWheel) + Math.abs(slipHood) < 1e-3) break;
  }
  return { v, spin: w, omega: W };
}

/* Flies one ball and says what became of it: "in", "out" (bounced back out), "hit" (a CELL or the
   frame) or "miss". cells come from hives(); bars are [from, to, radius]. */
export function shoot(b, cells, bars, p, v, spin, { h = 0.001, e = 0.5, mu = 0.25, rim = 0 } = {}) {
  const T = cells.find(c => c.target), mouth = T.faces.find(f => f.name === "mouth");
  const side = q => dot(add(q, mouth.p, -1), mouth.n);
  for (let t = 0; t < 4; t += h) {
    const [p2, v2] = step(b, p, v, spin, h);
    for (const c of cells) {
      if (c.target && side(p2) <= side(p) && side(p) > 0) continue;   // coming in at the opening: judged below
      if (c.target && side(p2) > 0 ? onRim(c, p2, b.r, rim) : touches(c, p2, b.r, rim)) return { end: "hit", what: c.target ? "own cell" : c.hive + " cell", p: p2, t };
    }
    if (bars.some(bar => onBar(bar, p2, b.r))) return { end: "hit", what: "frame", p: p2, t };
    if (side(p) > 0 && side(p2) <= 0) {
      const f = side(p) / (side(p) - side(p2)), q = add(p, add(p2, p, -1), f), vq = add(v, add(v2, v, -1), f);
      // The whole ball has to pass the rim: its path must stay a radius clear of every edge line.
      const dir = add([0, 0, 0], vq, 1 / len(vq));
      for (let k = 0; k < 5; k++) {
        const f2 = T.faces[k], from = add(q, T.rim[k], -1), nrm = cross(cross(f2.n, mouth.n), dir);
        if (dot(from, f2.n) > 0 || Math.abs(dot(from, nrm)) / len(nrm) < b.r) return { end: "miss", what: "rim " + f2.name, p: q, v: vq, t };
      }
      return { ...rattle(b, T, q, vq, spin, e, mu), p: q, v: vq, t };
    }
    if (p2[2] < b.r) return { end: "miss", what: "floor", p: p2, t };
    p = p2; v = v2;
  }
  return { end: "miss", what: "time", p, t: 4 };
}

/* Bounces inside the CELL until it settles or leaves through the opening. Each hit is worked out from
   momentum: the push into the panel first, then friction where they touch, up to mu times that push or
   whatever stops the slip, whichever is less. The ball is a thin shell. */
export function rattle(b, T, p, v, spin, e, mu) {
  const h = 0.0002, walls = T.faces.slice(0, 6), mouth = T.faces[6];
  let slow = 0;
  for (let t = 0; t < 3; t += h) {
    v = add(v, [0, 0, -G], h); p = add(p, v, h);
    for (const f of walls) {
      const gap = -dot(add(p, f.p, -1), f.n) - b.r;
      if (gap >= 0) continue;
      p = add(p, f.n, gap);
      const vn = dot(v, f.n);
      if (vn <= 0) continue;
      const push = b.m * (1 + e) * vn, arm = [b.r * f.n[0], b.r * f.n[1], b.r * f.n[2]], I = 2 / 3 * b.m * b.r * b.r;
      const at = add(v, cross(spin, arm)), slide = add(at, f.n, -dot(at, f.n)), speed = len(slide);
      v = add(v, f.n, -push / b.m);
      if (speed < 1e-9) continue;
      const rub = Math.min(mu * push, speed / (1 / b.m + b.r * b.r / I)), J = add([0, 0, 0], slide, -rub / speed);
      v = add(v, J, 1 / b.m); spin = add(spin, cross(arm, J), 1 / I);
    }
    if (dot(add(p, mouth.p, -1), mouth.n) > b.r) return { end: "out", settle: t };
    slow = len(v) < 0.2 && b.r * len(spin) < 0.2 ? slow + h : 0;
    if (slow > 0.06) return { end: "in", settle: t };
  }
  return { end: "in", settle: 3 };
}

/* No two balls bounce or grip quite alike: ± 0.1 on both.
   Fires N shots with every error drawn at random (the ± settings are two spreads) and returns the share
   that stay in the CELL. The robot aims for where it thinks it is; the ball leaves from where it is.
   shot: { hood, heading (radians), rpm, vPerRpm, spinPerMps } plus the robot's spot x, y in inches. */
export function simulate(P, shot, N, seed = 1, h = 0.004) {
  const cells = hives(P), bars = frame(P), R = random(seed), z = s => R.n() * s / 2, why = {};
  let scored = 0;
  const drive = P.speed * IN, om = P.rot * D2R;
  for (let i = 0; i < N; i++) {
    const hood = shot.hood + z(P.eHood) * D2R, late = z(P.eTime) / 1000;
    const rpm = shot.rpm * (shot.share ?? 1) + z(P.eRpm), v = rpm * shot.vPerRpm * (1 + z(P.eSpd / 100));
    const ball = { m: P.ballM / 1000, r: P.ballD / 2 * IN, rho: 1.2, cd: P.cd * (1 + z(P.eAero / 100)), lift: P.lift * (1 + z(P.eAero / 100)) };
    let vr = [0, 0], turn = om;
    if (!P.lead) { const a = 2 * Math.PI * R.u(); vr = [drive * Math.cos(a), drive * Math.sin(a)]; turn = R.u() < 0.5 ? om : -om; }
    else if (drive || om) vr = shot.drive;
    // The lead was worked out for the motion the robot believed it had.
    const off = P.lead && (drive || om) ? [z(P.eVel) * IN, z(P.eVel) * IN, z(P.eRot) * D2R] : [0, 0, 0];
    const timing = !P.lead ? 0 : late;
    const psi = shot.heading + z(P.eHead) * D2R + turn * timing;
    const cx = shot.x * IN + z(P.ePos) * IN + vr[0] * timing - z(P.eField) * IN, cy = shot.y * IN + z(P.ePos) * IN + vr[1] * timing - z(P.eField) * IN;
    const c = Math.cos(psi), s = Math.sin(psi), fx = c * P.exitFwd * IN - s * P.exitLat * IN, fy = s * P.exitFwd * IN + c * P.exitLat * IN;
    const w = turn + off[2], p = [cx + fx, cy + fy, P.launchH * IN - z(P.eField) * IN];
    const vel = [v * Math.cos(hood) * c + vr[0] + off[0] - w * fy, v * Math.cos(hood) * s + vr[1] + off[1] + w * fx, v * Math.sin(hood)];
    const spin = shot.spinPerMps * v, out = shoot(ball, cells, bars, p, vel, [spin * s, -spin * c, 0], { h, e: Math.min(Math.max(P.cor + z(0.1), 0), 0.95), mu: Math.max(P.mu + z(0.1), 0), rim: 0.5 * IN });
    if (out.end === "in") scored++; else { const k = out.end + (out.what ? " " + out.what : ""); why[k] = (why[k] || 0) + 1; }
  }
  return { share: scored / N, why };
}

/* Small seeded generator, normal draws. */
export function random(seed) {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}
export { IN, D2R, add, len, dot, cross };
