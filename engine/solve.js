/* Finds the shot most likely to go in from a spot. */
import { IN, DEG, GRAV, FIELD, KEEP_OUTS, MAX_BALLS } from "./season.js";
import { shooter, topSpeed } from "./shooter.js";
import { launch, fly, STEP, MAX_POINTS } from "./flight.js";
import { buildHives, capture } from "./hive.js";
import { planeCoords, insetsFor, spread, landings, roughMiss, clearAndIn, hitChance, betterAim, arrivals } from "./chance.js";

export { topSpeed };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const RHO = 1.2;                         // kg/m³

/* What each chance is called. */
export const LEVELS = [["guaranteed", 0.997], ["likely", 0.7], ["possible", 0.2]];
export const levelOf = p => p >= 0.997 ? 3 : p >= 0.7 ? 2 : p >= 0.2 ? 1 : 0;

/* The ball and the shooter alone: enough to fly a shot away from the HIVE. */
export function ballCtx(P) {
  const c = { P, dt: STEP };
  c.r = P.ballD / 2 * IN; c.m = Math.max(P.ballM, 1) / 1000;
  const k = 0.5 * RHO * Math.PI * c.r * c.r / c.m;
  c.kd = k * P.cd; c.km = k * P.lift;
  Object.assign(c, shooter(P, c.r, c.m));
  // Faster also means more spin, which lifts a little more: share more lift per share more speed.
  const slow = c.re / (c.r * Math.abs(c.roll));
  c.spinLift = c.roll ? slow / (2 + slow) : 0;
  c.h = P.launchH * IN; c.fwd = P.exitFwd * IN; c.lat = P.exitLat * IN;
  return c;
}

/* Everything about the settings that doesn't depend on where the robot stands. */
export function buildCtx(P) {
  const c = ballCtx(P);
  c.hood = P.hood.mode === "fixed" ? [P.hood.v, P.hood.v] : [P.hood.lo, P.hood.hi];
  c.hoodFixed = c.hood[1] - c.hood[0] < 0.05;
  const top = P.rpm.hi ?? topSpeed(P);
  c.rpm = P.rpm.mode === "fixed" ? [P.rpm.v, P.rpm.v] : [Math.min(P.rpm.lo || 0, top), top];
  c.rpmFixed = c.rpm[1] - c.rpm[0] < 1;
  c.balls = clamp(Math.round(P.burstN || 1), 1, MAX_BALLS);
  c.gap = Math.max(P.burstGap || 0, 0);
  c.cor = clamp(P.cor, 0, 0.95); c.mu = Math.max(P.mu, 0);
  // The ± settings cover 19 shots in 20: two spreads.
  c.err = {
    hood: P.eHood * DEG / 2, head: P.eHead * DEG / 2, rpm: P.eRpm / 2, spd: P.eSpd / 200, pos: P.ePos * IN / 2, field: P.eField * IN / 2,
    aero: P.eAero / 200, vel: P.eVel * IN / 2, rot: P.eRot * DEG / 2, time: P.eTime / 2000,
  };
  c.speed = Math.max(P.speed || 0, 0) * IN; c.om = (P.rot || 0) * DEG;
  c.moving = c.speed > 1e-9 || Math.abs(c.om) > 1e-9;
  c.lead = c.moving && !!P.lead;         // aims off to cancel its own motion
  c.anyWay = c.moving && !P.lead;        // or doesn't, and could be going any way
  c.half = P.robotSize / 2 * IN;
  buildHives(c, P);
  c.solids = [
    ["own", c.cells.find(q => q.target)], ["ownLow", c.cells.find(q => q.own && !q.raised)],
    ["otherUp", c.cells.find(q => !q.own && q.raised)], ["otherLow", c.cells.find(q => !q.own && !q.raised)], ["frame", c.tubes],
  ];
  c.path0 = new Float64Array(3 * MAX_POINTS);
  c.paths = Array.from({ length: 6 }, () => new Float64Array(3 * MAX_POINTS));
  c.spare = new Float64Array(3 * MAX_POINTS);
  /* Each ball's speed as a share of the first's. */
  c.ballSpeeds = rpm => {
    const out = [1];
    for (let k = 1, r = rpm; k < c.balls; k++) { r = c.after(r * (1 - c.dip), c.gap, rpm); out.push(r / rpm); }
    return out;
  };
  return c;
}

export function canStand(c, cx, cy) {
  const F = FIELD * IN, R = c.half;
  if (cx < R - 1e-6 || cx > F - R + 1e-6 || cy < R - 1e-6 || cy > F - R + 1e-6) return false;
  return !KEEP_OUTS.some(([x, y, w, d]) => Math.abs(cx - x * IN) < w / 2 * IN + R - 1e-6 && Math.abs(cy - y * IN) < d / 2 * IN + R - 1e-6);
}

function robotAt(c, cx, cy) {
  const S = { cx, cy, vrx: 0, vry: 0, om: 0 };
  if (c.lead) {
    const a = c.P.dirAngle * DEG + (c.P.dirMode === "field" ? 0 : Math.atan2(c.M0[1] - cy, c.M0[0] - cx));
    S.vrx = c.speed * Math.cos(a); S.vry = c.speed * Math.sin(a); S.om = c.om;
  }
  return S;
}

/* ---------- aiming ---------- */
/* Heading and distance that point the shooter's exit at T, turned a further `lead`. */
function aimAt(c, S, T, lead) {
  const dx = T[0] - S.cx, dy = T[1] - S.cy, far = Math.hypot(dx, dy);
  const psi = Math.atan2(dy, dx) - Math.asin(clamp(c.lat / far, -1, 1)) + lead;
  const ch = Math.cos(psi), sh = Math.sin(psi), ex = T[0] - S.cx - ch * c.fwd + sh * c.lat, ey = T[1] - S.cy - sh * c.fwd - ch * c.lat;
  const D = Math.hypot(ex, ey);
  return { psi, D, dhx: ex / D, dhy: ey / D, close: far < Math.abs(c.lat) + 0.05 || far - c.fwd < 0.1 };
}
const TOL = 0.0003;

/* Speed and heading that carry the ball through T at a hood angle. guess: ball speed as a multiple of
   the speed that would do it without air. Returns { v, psi, D } or { why }. */
export function aimSpeed(c, S, T, alpha, guess = 1.06) {
  if (c.lead) return aimMoving(c, S, T, alpha, guess);
  const vmin = Math.max(c.rpm[0] * c.vPerRpm, 0.3), vmax = Math.max(c.rpm[1] * c.vPerRpm, 0.31);
  const tan = Math.tan(alpha), cos = Math.cos(alpha);
  const a = aimAt(c, S, T, 0);
  if (a.close) return { why: "close" };
  const rise = a.D * tan - (T[2] - c.h);
  if (rise <= 0.002) return { why: "flat" };              // pointed below the target
  const vac = Math.sqrt(GRAV / 2 * a.D * a.D / rise) / cos;
  let v = clamp(vac * guess, vmin, vmax), lo = vmin, hi = vmax, vp = 0, zp = 0;
  for (let i = 0; i < 40; i++) {
    const f = fly(c, launch(c, S, alpha, v, a.psi, false), "reach", a), dz = f.z - T[2];
    if (dz < 0) lo = v; else hi = v;
    if (Math.abs(dz) < TOL) return { v, psi: a.psi, D: a.D, ratio: v / vac };
    if (dz < 0 && v >= vmax - 1e-9) return { why: "slow" };
    if (dz > 0 && v <= vmin + 1e-9) return { why: "fast" };
    let slope = GRAV * a.D * a.D / (v * v * v * cos * cos);
    if (vp && Math.abs(v - vp) > 1e-7) { const s = (dz - zp) / (v - vp); if (s > 0.2 * slope && f.reached) slope = s; }
    vp = v; zp = dz;
    let next = f.reached ? v - dz / slope : v * 1.12;
    if (next <= lo || next >= hi) next = next >= hi && hi >= vmax ? vmax : next <= lo && lo <= vmin ? vmin : (lo + hi) / 2;
    v = clamp(next, vmin, vmax);
    if (hi - lo < 1e-7) break;
  }
  return { why: "slow" };
}

/* The same from a moving robot, where speed and heading have to be found together. Starts from the
   answer without air, then corrects both from where each flight goes. */
function aimMoving(c, S, T, alpha, guess) {
  const vmin = Math.max(c.rpm[0] * c.vPerRpm, 0.3), vmax = Math.max(c.rpm[1] * c.vPerRpm, 0.31), sin = Math.sin(alpha), cos = Math.cos(alpha);
  const base = aimAt(c, S, T, 0);
  if (base.close) return { why: "close" };
  let a = base, vac = 0;
  for (let k = 0; k < 3; k++) {
    const ch = Math.cos(a.psi), sh = Math.sin(a.psi), wx = S.vrx - S.om * (sh * c.fwd + ch * c.lat), wy = S.vry + S.om * (ch * c.fwd - sh * c.lat);
    const X = a.D * a.dhx, Y = a.D * a.dhy, over = t => T[2] - c.h + GRAV / 2 * t * t - sin / cos * Math.hypot(X - wx * t, Y - wy * t);
    // Below zero the ball gets there under the target, above zero over it.
    let lo = -1, hi = 0;
    for (let t = 0; t <= 2.5; t += 0.05) if (over(t) < 0) lo = t; else if (lo >= 0) { hi = t; break; }
    if (!hi) return { why: lo < 0 ? "flat" : "slow" };
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (over(m) < 0) lo = m; else hi = m; }
    const ux = X / hi - wx, uy = Y / hi - wy;
    vac = Math.hypot(ux, uy) / cos; a = aimAt(c, S, T, turned(Math.atan2(uy, ux) - base.psi));
    if (!c.fwd && !c.lat) break;
  }
  let v = clamp(vac * guess, vmin, vmax), J = null, was = null;
  for (let i = 0; i < 30; i++) {
    const L = launch(c, S, alpha, v, a.psi, true), f = fly(c, L, "reach", a), dz = f.z - T[2];
    if (Math.abs(dz) < TOL && Math.abs(f.lat) < TOL) return { v, psi: a.psi, D: a.D, ratio: v / vac };
    if (dz < 0 && v >= vmax - 1e-9 && was?.v === v) return { why: "slow" };
    if (dz > 0 && v <= vmin + 1e-9 && was?.v === v) return { why: "fast" };
    let dv, dp;
    if (!f.reached) { J = null; dv = 0.12 * v; dp = 0; }
    else {
      const px = was && v - was.v, pp = was && a.psi - was.psi, long = px * px + pp * pp;
      if (J && long > 1e-16) {      // what the last change really did
        const ez = (dz - was.dz - J[0] * px - J[1] * pp) / long, el = (f.lat - was.lat - J[2] * px - J[3] * pp) / long;
        J = [J[0] + ez * px, J[1] + ez * pp, J[2] + el * px, J[3] + el * pp];
      } else {                      // how a flight without air would change
        const t = f.t, ch = Math.cos(a.psi), sh = Math.sin(a.psi), ra = v * cos * (ch * a.dhx + sh * a.dhy), rl = v * cos * (sh * a.dhx - ch * a.dhy);
        const ua = Math.max(L.vx * a.dhx + L.vy * a.dhy, 0.05), ul = L.vy * a.dhx - L.vx * a.dhy, fall = (L.vz - GRAV * t) * t / ua;
        J = [sin * t - fall * ra / v, fall * rl, t * (rl - ul / ua * ra) / v, t * (ra + ul / ua * rl)];
      }
      const det = J[0] * J[3] - J[1] * J[2];
      if (Math.abs(det) < 1e-9) return { why: "slow" };
      dv = clamp(-(J[3] * dz - J[1] * f.lat) / det, -0.3 * v, 0.3 * v); dp = clamp(-(J[0] * f.lat - J[2] * dz) / det, -0.4, 0.4);
    }
    was = { v, psi: a.psi, dz, lat: f.lat };
    v = clamp(v + dv, vmin, vmax); a = aimAt(c, S, T, turned(a.psi + dp - base.psi));
  }
  return { why: "slow" };
}
const turned = x => x - 2 * Math.PI * Math.round(x / (2 * Math.PI));

/* Heading only, for a hood and flywheel that are both fixed. */
function aimHeading(c, S, T, alpha, v) {
  let lead = 0, a = aimAt(c, S, T, 0);
  if (a.close) return { why: "close" };
  for (let i = 0; c.lead && i < 8; i++) {
    const f = fly(c, launch(c, S, alpha, v, a.psi, true), "reach", a);
    if (!f.reached || Math.abs(f.lat) < TOL) break;
    // The robot's own speed carries part of the way there, so the shooter has to turn by more than the miss.
    const L = launch(c, S, alpha, v, a.psi, true), own = v * Math.cos(alpha) * (Math.cos(a.psi) * a.dhx + Math.sin(a.psi) * a.dhy);
    lead = clamp(lead - f.lat / a.D * clamp((L.vx * a.dhx + L.vy * a.dhy) / own || 1, 0.3, 3), -1.5, 1.5); a = aimAt(c, S, T, lead);
  }
  return { v, psi: a.psi, D: a.D };
}

/* Hood angles that carry a ball of fixed speed through T: a flat one and a lob, when in range. */
function aimHoods(c, S, T, v) {
  const [lo, hi] = c.hood, n = Math.max(2, Math.ceil((hi - lo) / 3)), out = [];
  const miss = deg => { const h = aimHeading(c, S, T, deg * DEG, v); return h.why ? NaN : fly(c, launch(c, S, deg * DEG, v, h.psi, c.lead), "reach", aimBack(c, S, T, h)).z - T[2]; };
  let a = lo, fa = miss(a);
  for (let i = 1; i <= n; i++) {
    const b = lo + (hi - lo) * i / n, fb = miss(b);
    if (fa < 0 !== fb < 0) {
      let x0 = a, x1 = b, f0 = fa;
      for (let k = 0; k < 24 && x1 - x0 > 1e-3; k++) { const m = (x0 + x1) / 2, fm = miss(m); if (fm < 0 === f0 < 0) { x0 = m; f0 = fm; } else x1 = m; }
      out.push((x0 + x1) / 2);
    }
    a = b; fa = fb;
  }
  return { hoods: out, short: fa < 0 };
}
const aimBack = (c, S, T, h) => { const a = aimAt(c, S, T, 0); return aimAt(c, S, T, h.psi - a.psi); };

/* ---------- one shot ---------- */
const spotIn = (c, s, w) => [c.M0[0] + s, c.M0[1] + w * c.wH[1], c.M0[2] + w * c.wH[2]];

/* Flies a shot and works out its spread. miss: its rough miss share at the best aim point it could use. */
function tryShot(c, S, alpha, sol, freeAim) {
  const o = { alpha, v: sol.v, psi: sol.psi, D: sol.D, ratio: sol.ratio, L: launch(c, S, alpha, sol.v, sol.psi, c.lead) };
  const tr = o.tr = fly(c, o.L, "mouth", { path: c.path0 });
  if (!tr.crossed) return { ...o, why: "short" };
  const sp = Math.hypot(tr.vx, tr.vy, tr.vz), d = o.d = [tr.vx / sp, tr.vy / sp, tr.vz / sp];
  o.dn = d[0] * c.nH[0] + d[1] * c.nH[1] + d[2] * c.nH[2];
  [o.s, o.w] = planeCoords(c, tr.x, tr.y, tr.z);
  if (o.dn > -0.12) return { ...o, why: "edge" };
  o.ins = insetsFor(c, d);
  if (!spread(c, S, o)) return { ...o, why: "short" };
  o.lands = landings(c, S, o);
  slideAim(c, o, freeAim);
  return o;
}

/* Each way to move, with the way back. */
const UP = [0, 1], DOWN = [0, -1], RIGHT = [1, 0], LEFT = [-1, 0];
UP[2] = DOWN; DOWN[2] = UP; RIGHT[2] = LEFT; LEFT[2] = RIGHT;
const SIDEWAYS = [RIGHT, LEFT], ALL_WAYS = [UP, DOWN, RIGHT, LEFT];
/* Finds the landing point, sideways and up from this one, where the fewest balls would miss. */
function slideAim(c, o, freeAim) {
  const ways = freeAim === "sideways" ? SIDEWAYS : ALL_WAYS;
  let step = 0.03, s = o.s, w = o.w, back = null;
  o.miss = roughMiss(c, o, s, w);
  for (let i = 0; i < 60 && step > 0.0008; i++) {
    let moved = false;
    for (const go of ways) {
      if (go === back) continue;                       // where it just came from
      const most = o.miss * (1 - 1e-9), m = roughMiss(c, o, s + go[0] * step, w + go[1] * step, most);
      if (m < most) { o.miss = m; s += go[0] * step; w += go[1] * step; moved = true; back = go[2]; break; }
    }
    if (!moved) { step /= 2; back = null; }
  }
  o.aim = [s, w];
}

/* Adds what the rough number leaves out: the way there, bouncing back out, and the exact sum. kept: the
   share that stays in, when a shot much like it already showed that all do. */
function finish(c, S, o, kept) {
  hitChance(c, S, o);
  o.through = 1;
  o.balls = o.hit > 0.99 ? o.lands.map(() => 1 - o.hit) : clearAndIn(c, S, o);
  o.kept = kept ?? (Math.max(...o.balls) < 0.01 ? 1 : staysIn(c, S, o));
  return tally(c, o);
}
function tally(c, o) {
  const per = o.lands.length / c.balls;
  o.each = Array.from({ length: c.balls }, (_, k) => o.kept * o.balls.slice(k * per, (k + 1) * per).reduce((x, y) => x + y, 0) / per);
  o.chance = o.each.reduce((x, y) => x + y, 0) / c.balls;
  o.missAll = 1 - o.chance;
  return o;
}

/* Share of the balls through the opening that stay in the CELL. While searching (SOME), a few with errors
   twice as big are enough: if plenty land and none come back out, all of them stay. For the answer they're
   always counted, so a Guaranteed spot has had MANY balls stay in. Fewer do where most miss anyway. */
const FEW = 24, SOME = 32, SURE = 100, MANY = 300, ENOUGH = 80;
function staysIn(c, S, o, count = SOME, settled = null) {
  let n = 0, safe = count === SOME && capture(c, o.tr, c.cor).captured;
  if (safe) arrivals(c, S, o, 0, FEW, 2, (t, e, mu) => { n++; return safe = capture(c, t, e, false, mu).captured; });
  if (safe && n >= FEW / 2) return 1;
  const plenty = o.through > 0.9 ? MANY : ENOUGH;
  // A bigger count goes on from a smaller one, since its first balls are the same.
  const k = o.count ??= { next: 0, n: 0, stay: 0, enough: false };
  if (!k.enough) arrivals(c, S, o, k.next, count, 1, (t, e, mu, i) => {
    k.n++; if (capture(c, t, e, false, mu).captured) k.stay++;
    k.enough = k.n >= plenty && k.stay === k.n; k.next = i + 1;
    return !k.enough && !settled?.(k.stay, k.n, count - i - 1);
  });
  k.next = Math.max(k.next, count);
  return k.n ? k.stay / k.n : 1;
}

/* The smallest gain worth another flight: less when only a few balls miss. */
const worth = (o, most) => Math.min(most, 0.2 * o.missAll);

/* ---------- one spot ---------- */
const STEP_DEG = 5;
const WHY = ["close", "flat", "fast", "slow", "short", "edge"];

/* The best shot from a spot (meters). Returns { chance, best, why }: chance is -1 where a robot can't
   stand, unless asked for anywhere. why says what stops it when nothing goes in. bandOnly: the chance only
   has to be at the right level, so the last count stops once that can't change. */
export function evalCell(c, cx, cy, anywhere = false, bandOnly = false) {
  if (!anywhere && !canStand(c, cx, cy)) return { x: cx, y: cy, chance: -1, why: "keepout", best: null };
  const S = robotAt(c, cx, cy), res = { x: cx, y: cy, chance: 0, why: null, best: null, S };
  const mid = spotIn(c, 0, (c.kr * c.Hp) / (1 + c.kr)), shots = [];
  let why = -1;
  const fail = w => { why = Math.max(why, WHY.indexOf(w)); };
  const freeAim = c.rpmFixed && c.hoodFixed ? "sideways" : "all";
  let ratio;
  const at = (deg, T, was) => {
    const sol = c.rpmFixed ? aimHeading(c, S, T, deg * DEG, c.rpm[0] * c.vPerRpm) : aimSpeed(c, S, T, deg * DEG, was ?? ratio);
    if (sol.why) { fail(sol.why); return null; }
    if (sol.ratio) ratio = sol.ratio;
    const o = tryShot(c, S, deg * DEG, sol, freeAim);
    o.deg = deg;
    if (o.why) { fail(o.why); return null; }
    return o;
  };
  // Scan the hood's range in longer steps (within 0.05 in, and only used to compare), then close in on
  // the best angle.
  c.dt = 3 * STEP;
  let aims = [];
  if (c.rpmFixed && !c.hoodFixed) {
    const found = aimHoods(c, S, mid, c.rpm[0] * c.vPerRpm);
    for (const deg of found.hoods) { const o = at(deg, mid); if (o) shots.push(o); }
    if (!found.hoods.length) fail(found.short ? "slow" : "fast");
  } else {
    const [lo, hi] = c.hood, n = c.hoodFixed ? 0 : Math.max(1, Math.round((hi - lo) / STEP_DEG));
    for (let i = 0; i <= n; i++) { const deg = n ? lo + (hi - lo) * i / n : lo, o = at(deg, mid); aims.push(o); if (o) shots.push(o); }
    // The window can be narrower than a step: where shots start or stop working, look between.
    for (let i = 0; i < n; i++) if (!aims[i] !== !aims[i + 1]) {
      const w = (hi - lo) / n, o = at(lo + w * (i + 0.5), mid);
      if (o) shots.push(o);
    }
  }
  if (!shots.length) { res.why = WHY[why] || "slow"; return res; }
  shots.sort((a, b) => a.miss - b.miss);
  // Close in between the best angle and the ones beside it, unless it nearly always goes in, or never.
  const gap = c.hoodFixed || c.rpmFixed ? 0 : 1.6 * (c.hood[1] - c.hood[0]) / Math.max(1, aims.length - 1);
  for (let k = 0; gap && k < 3; k++) {
    const b = shots[0], beside = side => shots.filter(o => (o.deg - b.deg) * side > 0 && Math.abs(o.deg - b.deg) < gap).sort((p, q) => Math.abs(p.deg - b.deg) - Math.abs(q.deg - b.deg))[0];
    const l = beside(-1), r = beside(1), x1 = l ? l.deg - b.deg : 0, x2 = r ? r.deg - b.deg : 0;
    if (x2 - x1 < 0.4 || (k && (b.miss < 0.002 || b.miss > 0.9))) break;
    let x = 0;
    if (l && r) {      // lowest point of the parabola through the three
      const f = o => Math.log(o.miss + 1e-280), y1 = f(l) - f(b), y2 = f(r) - f(b), den = 2 * (y1 * x2 - y2 * x1);
      x = den ? (y1 * x2 * x2 - y2 * x1 * x1) / den : 0;
    }
    if (Math.abs(x) < 0.15 || x <= x1 || x >= x2) x = (-x1 > x2 ? x1 : x2) / 2;
    const o = at(b.deg + x, mid, b.ratio);
    if (!o) break;
    shots.push(o); shots.sort((p, q) => p.miss - q.miss);
  }
  // Fly a shot in full detail at a point in the opening, and count everything that could go wrong.
  c.dt = STEP;
  const shoot = (deg, aim, was, kept) => {
    const T = spotIn(c, ...aim);
    let o;
    if (freeAim === "sideways") o = at(deg, [c.M0[0] + aim[0], mid[1], mid[2]]);
    else if (!c.rpmFixed) o = at(deg, T, was);
    else {
      const hoods = aimHoods(c, S, T, c.rpm[0] * c.vPerRpm).hoods.sort((a, b) => Math.abs(a - deg) - Math.abs(b - deg));
      o = hoods.length ? at(hoods[0], T) : null;
    }
    if (o) { o.miss = roughMiss(c, o, o.s, o.w); finish(c, S, o, kept); }
    return o;
  };
  // Aim again with what the real flights showed. Where good shots clip something on the way, weigh
  // every way to miss and aim where the fewest happen.
  const clips = q => !c.anyWay && q.chance <= q.through * q.kept - worth(q, 0.01);
  const around = q => {
    for (let k = 0, far = 0.12; k < (q.chance < 0.15 ? 2 : 5) && q.chance < 0.999; k++) {
      const past = clips(q);
      let aim = null;
      if (past) {
        const to = betterAim(c, q, freeAim === "sideways", far);
        if (to && to.gain > (q.chance < 0.15 ? 0.03 : worth(q, 0.01))) aim = to.aim;
      } else if (q.chance > 0.02) {
        slideAim(c, q, freeAim);
        if (Math.hypot(q.aim[0] - q.s, q.aim[1] - q.w) > 0.004) aim = q.aim;
      }
      const again = aim && shoot(q.deg, aim, q.ratio, q.kept === 1 ? 1 : undefined), won = again ? q.missAll - again.missAll : 0;
      if (won > 0) q = again; else if (past && again) far /= 2;
      if (!past && won < worth(q, 0.01) || !again) break;
    }
    return q;
  };
  const blocked = q => clips(q) && q.chance > 0.05 && q.through - q.chance > 0.01;
  // Best first, until no other could beat it.
  let best = null;
  if (c.anyWay) shots.length = Math.min(shots.length, 3);      // every direction gets flown, so only the best few
  for (const o of shots) {
    // Another angle can only win back what the best one loses on the way there or by bouncing out.
    if (best && (o.miss >= best.missAll || o.miss - best.first > best.through - best.chance - worth(best, 0.005))) break;
    let q = shoot(o.deg, o.aim, o.ratio) || shoot(o.deg, [0, (c.kr * c.Hp) / (1 + c.kr)], o.ratio);
    if (!q) continue;
    q = around(q);
    q.first = o.miss;
    if (!best || q.missAll < best.missAll) best = q;
  }
  // With something straight ahead, the way past may be on either side of it, or over or under it at a
  // hood angle between the ones tried.
  if (best && blocked(best)) for (const s of [-0.13, 0, 0.13]) {
    const o = Math.hypot(s - best.s, 0.15 - best.w) > 0.06 && shoot(best.deg, [s, 0.15], best.ratio), end = o && o.chance > 0.05 && around(o);
    if (end && end.missAll < best.missAll) best = end;
  }
  for (const turn of best && !c.hoodFixed && !c.rpmFixed ? [2, -2] : []) {
    for (let k = 0; k < 2 && blocked(best); k++) {
      const deg = clamp(best.deg + turn, ...c.hood), o = Math.abs(deg - best.deg) > 0.5 && shoot(deg, [best.s, best.w], best.ratio), end = o && around(o);
      if (!end || end.missAll >= best.missAll) break;
      best = end;
    }
  }
  if (!best) { res.why = WHY[why] || "slow"; return res; }
  // The winner may only have been lucky with the few balls tried, so count again with more. Where balls
  // come back out, an angle beside it may keep more of them in.
  const recount = (o, count) => { o.kept = staysIn(c, S, o, count); return tally(c, o); };
  if (best.chance > 0.01) recount(best, SURE);
  for (const turn of best.chance > 0.05 && 1 - best.kept > 0.002 && !c.hoodFixed && !c.rpmFixed ? [3, -3, 1.5, -1.5] : []) {
    for (let k = 0; k < 3; k++) {
      const deg = clamp(best.deg + turn, ...c.hood), o = Math.abs(deg - best.deg) > 0.5 && shoot(deg, [best.s, best.w], best.ratio, 1);
      if (!o || o.missAll >= best.missAll || recount(o, SURE).missAll >= best.missAll) break;
      best = o;
    }
  }
  if (best.chance > 0.01) {
    const all = best.balls.reduce((x, y) => x + y, 0) / best.balls.length;
    best.kept = staysIn(c, S, best, MANY, bandOnly ? (stay, n, left) => levelOf(all * stay / (n + left) - 1e-9) === levelOf(all * (stay + left) / (n + left) + 1e-9) : null);
    tally(c, best);
  }
  res.best = best; res.chance = best.chance;
  if (best.chance < 0.2) {
    res.why = best.dn > -0.35 && best.through < 0.2 && best.hit < 0.5 ? "edge" : best.hit > 0.5 && best.hit >= 1 - best.through ? "blocked" : best.kept < 0.5 ? "bounce" : c.rpmFixed || c.hoodFixed ? "fixed" : "spread";
  }
  return res;
}

/* The chance of one given shot from a spot: x and y in meters, the rest as the page shows them. */
export function chanceOf(c, x, y, hood, rpm, heading) {
  const S = robotAt(c, x, y);
  c.dt = STEP;
  const o = tryShot(c, S, hood * DEG, { v: rpm * c.vPerRpm, psi: heading * DEG }, "all");
  if (o.why) return 0;
  finish(c, S, o, 1);
  if (o.chance > 0.01) { o.kept = staysIn(c, S, o, MANY); tally(c, o); }
  return o.chance;
}

export function gridPts(size, res) {
  const R = size / 2, n = Math.max(2, Math.round((FIELD - size) / res) + 1);
  return Array.from({ length: n }, (_, i) => R + (FIELD - size) * i / (n - 1));
}
