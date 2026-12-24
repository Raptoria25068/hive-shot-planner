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
  const W = Math.sqrt(wx * wx + wy * wy + wz * wz), spins = km > 0 && W > 1e-9;
  const M = c.M0, N = c.nH, mouth = stop === "mouth", n = Math.ceil(T_MAX / dt), half = 0.5 * dt;
  let x = L.ex, y = L.ey, z = L.ez, vx = L.vx, vy = L.vy, vz = L.vz, t = 0, apex = z, sPrev = 0, latPrev = 0;
  let fPrev = mouth ? (x - M[0]) * N[0] + (y - M[1]) * N[1] + (z - M[2]) * N[2] : 0;
  if (path) { path[0] = x; path[1] = y; path[2] = z; }
  for (let i = 1; i <= n; i++) {
    let sp = Math.sqrt(vx * vx + vy * vy + vz * vz), k = kd * sp;
    let ax = -k * vx, ay = -k * vy, az = -GRAV - k * vz;
    // Lift coefficient 1 / (2 + v / (r w)), at right angles to the path and the spin.
    if (spins) { const f = km * r * sp / (2 * r * W + sp); ax += f * (wy * vz - wz * vy); ay += f * (wz * vx - wx * vz); az += f * (wx * vy - wy * vx); }
    const hx = vx + half * ax, hy = vy + half * ay, hz = vz + half * az;
    sp = Math.sqrt(hx * hx + hy * hy + hz * hz); k = kd * sp;
    let bx = -k * hx, by = -k * hy, bz = -GRAV - k * hz;
    if (spins) { const f = km * r * sp / (2 * r * W + sp); bx += f * (wy * hz - wz * hy); by += f * (wz * hx - wx * hz); bz += f * (wx * hy - wy * hx); }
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
