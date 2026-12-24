/* The ball in the air: gravity, drag and lift from its spin, in 8 ms midpoint steps (within 0.01 in of a
   0.5 ms fourth-order run). SI units. */
import { GRAV } from "./season.js";

export const STEP = 0.008;
const T_MAX = 3;
export const MAX_POINTS = Math.ceil(T_MAX / STEP) + 2;

/* Leaves the shooter at hood angle `alpha`, speed `v` and heading `psi`, from a robot at S.
   S.vrx, S.vry and S.om are the robot's own motion, added when `moving`. */
export function launch(c, S, alpha, v, psi, moving) {
  const ch = Math.cos(psi), sh = Math.sin(psi), ca = Math.cos(alpha);
  const ex = S.cx + ch * c.fwd - sh * c.lat, ey = S.cy + sh * c.fwd + ch * c.lat;
  let vx = v * ca * ch, vy = v * ca * sh;
  if (moving) { vx += S.vrx - S.om * (ey - S.cy); vy += S.vry + S.om * (ex - S.cx); }
  const w = c.roll * v / c.re;
  return { ex, ey, ez: c.h, vx, vy, vz: v * Math.sin(alpha), wx: w * sh, wy: -w * ch, wz: 0 };
}

/* One flight. Stops where `stop` says:
   "mouth": first time through the raised CELL's opening plane, going in;
   "reach": `D` meters along (dhx, dhy) from the exit;
   "floor": the ball touches the tiles.
   drag and lift scale the ball's own. path (optional) receives x, y, z of every step. */
export function fly(c, L, stop, { drag = 1, lift = 1, D = 0, dhx = 0, dhy = 0, path = null, dt = c.dt || STEP } = {}) {
  const kd = c.kd * drag, km = c.km * lift, r = c.r, wx = L.wx, wy = L.wy, wz = L.wz;
  const W = Math.sqrt(wx * wx + wy * wy + wz * wz), spins = km > 0 && W > 1e-9, kr = km * r, rim = 2 * r * W;
  const M = c.M0, N = c.nH, mouth = stop === "mouth", n = Math.ceil(T_MAX / dt), half = 0.5 * dt;
  let x = L.ex, y = L.ey, z = L.ez, vx = L.vx, vy = L.vy, vz = L.vz, t = 0, apex = z, sPrev = 0, latPrev = 0;
  let fPrev = mouth ? (x - M[0]) * N[0] + (y - M[1]) * N[1] + (z - M[2]) * N[2] : 0;
  if (path) { path[0] = x; path[1] = y; path[2] = z; }
  for (let i = 1; i <= n; i++) {
    let sp = Math.sqrt(vx * vx + vy * vy + vz * vz), k = kd * sp;
    let ax = -k * vx, ay = -k * vy, az = -GRAV - k * vz;
    // Lift coefficient 1 / (2 + v / (r w)), at right angles to the path and the spin.
    if (spins) { const f = kr * sp / (rim + sp); ax += f * (wy * vz - wz * vy); ay += f * (wz * vx - wx * vz); az += f * (wx * vy - wy * vx); }
    const hx = vx + half * ax, hy = vy + half * ay, hz = vz + half * az;
    sp = Math.sqrt(hx * hx + hy * hy + hz * hz); k = kd * sp;
    let bx = -k * hx, by = -k * hy, bz = -GRAV - k * hz;
    if (spins) { const f = kr * sp / (rim + sp); bx += f * (wy * hz - wz * hy); by += f * (wz * hx - wx * hz); bz += f * (wx * hy - wy * hx); }
    const nx = x + dt * hx, ny = y + dt * hy, nz = z + dt * hz, nvx = vx + dt * bx, nvy = vy + dt * by, nvz = vz + dt * bz;
    if (path && 3 * i + 2 < path.length) { path[3 * i] = nx; path[3 * i + 1] = ny; path[3 * i + 2] = nz; }
    if (stop === "reach") {
      const s = (nx - L.ex) * dhx + (ny - L.ey) * dhy, lat = -(nx - L.ex) * dhy + (ny - L.ey) * dhx;
      if (s >= D) {
        const f = (D - sPrev) / (s - sPrev);
        return { reached: true, z: z + f * (nz - z), lat: latPrev + f * (lat - latPrev), t: t + f * dt };
      }
      // Fell short: the farther short, the lower it counts, so a search for speed always has a slope.
      if (nz < -0.05 || (i > 4 && s < sPrev)) return { reached: false, z: Math.min(nz, 0) - 2 * (D - s), lat, t };
      sPrev = s; latPrev = lat;
    } else if (stop === "floor") {
      if (nz <= r) {
        const f = (z - r) / (z - nz);
        return { landed: true, s: Math.hypot(x + f * (nx - x) - L.ex, y + f * (ny - y) - L.ey), t: t + f * dt, n: i };
      }
    } else {
      const fN = (nx - M[0]) * N[0] + (ny - M[1]) * N[1] + (nz - M[2]) * N[2];
      if (fPrev > 0 && fN <= 0) {
        const f = fPrev / (fPrev - fN);
        const o = { crossed: true, n: i, x: x + f * (nx - x), y: y + f * (ny - y), z: z + f * (nz - z), vx: vx + f * (nvx - vx), vy: vy + f * (nvy - vy), vz: vz + f * (nvz - vz), wx, wy, wz, t: t + f * dt, apex };
        if (path) { path[3 * i] = o.x; path[3 * i + 1] = o.y; path[3 * i + 2] = o.z; }
        return o;
      }
      if (nz < r) return { crossed: false, n: i, x: nx, y: ny, z: nz, t: t + dt, apex };
      fPrev = fN;
    }
    x = nx; y = ny; z = nz; vx = nvx; vy = nvy; vz = nvz; t += dt;
    if (z > apex) apex = z;
  }
  return { crossed: false, reached: false, landed: false, n, x, y, z: stop === "reach" ? z - 2 * D : z, s: 0, lat: 0, t, apex };
}

/* Several flights to the raised CELL's opening at once, in the same steps as fly and to the same last
   digit. A processor gets more done while it waits on each one's square roots. lanes: LANE numbers a ball,
   filled by `board`. Where a ball crosses the opening, its place and speed there are left in its lane and
   crossed[i] is 1. */
export const LANE = 13;
export function board(c, lanes, i, L, drag, lift) {
  const o = i * LANE, W = Math.sqrt(L.wx * L.wx + L.wy * L.wy + L.wz * L.wz), km = c.km * lift, spins = km > 0 && W > 1e-9;
  lanes[o] = L.ex; lanes[o + 1] = L.ey; lanes[o + 2] = L.ez; lanes[o + 3] = L.vx; lanes[o + 4] = L.vy; lanes[o + 5] = L.vz;
  lanes[o + 6] = L.wx; lanes[o + 7] = L.wy; lanes[o + 8] = L.wz; lanes[o + 9] = c.kd * drag; lanes[o + 10] = spins ? km * c.r : 0; lanes[o + 11] = spins ? 2 * c.r * W : 1;
}
export function flyTogether(c, lanes, count, crossed) {
  const dt = c.dt || STEP, half = 0.5 * dt, n = Math.ceil(T_MAX / dt), r = c.r, [M0, M1, M2] = c.M0, [N0, N1, N2] = c.nH;
  let up = count;
  for (let b = 0, o = 0; b < count; b++, o += LANE) { crossed[b] = 2; lanes[o + 12] = (lanes[o] - M0) * N0 + (lanes[o + 1] - M1) * N1 + (lanes[o + 2] - M2) * N2; }
  for (let i = 1; i <= n && up; i++) for (let b = 0, o = 0; b < count; b++, o += LANE) {
    if (crossed[b] !== 2) continue;
    const x = lanes[o], y = lanes[o + 1], z = lanes[o + 2], vx = lanes[o + 3], vy = lanes[o + 4], vz = lanes[o + 5], wx = lanes[o + 6], wy = lanes[o + 7], wz = lanes[o + 8];
    const kd = lanes[o + 9], kr = lanes[o + 10], rim = lanes[o + 11], fPrev = lanes[o + 12];
    let sp = Math.sqrt(vx * vx + vy * vy + vz * vz), k = kd * sp, f = kr * sp / (rim + sp);
    const hx = vx + half * (-k * vx + f * (wy * vz - wz * vy)), hy = vy + half * (-k * vy + f * (wz * vx - wx * vz)), hz = vz + half * (-GRAV - k * vz + f * (wx * vy - wy * vx));
    sp = Math.sqrt(hx * hx + hy * hy + hz * hz); k = kd * sp; f = kr * sp / (rim + sp);
    const nvx = vx + dt * (-k * hx + f * (wy * hz - wz * hy)), nvy = vy + dt * (-k * hy + f * (wz * hx - wx * hz)), nvz = vz + dt * (-GRAV - k * hz + f * (wx * hy - wy * hx));
    const nx = x + dt * hx, ny = y + dt * hy, nz = z + dt * hz, fN = (nx - M0) * N0 + (ny - M1) * N1 + (nz - M2) * N2;
    if (fPrev > 0 && fN <= 0) {
      const g = fPrev / (fPrev - fN);
      lanes[o] = x + g * (nx - x); lanes[o + 1] = y + g * (ny - y); lanes[o + 2] = z + g * (nz - z);
      lanes[o + 3] = vx + g * (nvx - vx); lanes[o + 4] = vy + g * (nvy - vy); lanes[o + 5] = vz + g * (nvz - vz);
      crossed[b] = 1; up--;
    } else if (nz < r) { crossed[b] = 0; up--; }
    else { lanes[o] = nx; lanes[o + 1] = ny; lanes[o + 2] = nz; lanes[o + 3] = nvx; lanes[o + 4] = nvy; lanes[o + 5] = nvz; lanes[o + 12] = fN; }
  }
  for (let b = 0; b < count; b++) if (crossed[b] === 2) crossed[b] = 0;
}
