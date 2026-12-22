/* What the field map can show, and the colors for it. Works on the solver's maps, one per ball. */
import { AT, ballsToTip, LEVELS, levelOf, LOADING, MAX_BALLS, PER } from "../engine/index.js";
import { prefs, state } from "./store.js";

export const LEVEL_NAMES = ["Too unlikely", "Possible", "Likely", "Guaranteed"];
const pct = p => `${Math.round(p * 1000) / 10}%`;
export const LEVEL_KEYS = [3, 2, 1].map(l => [l, `${LEVEL_NAMES[l]} · ${pct(LEVELS[3 - l][1])} or more go in`]);
/* Chance as people say it: whole numbers, with a tenth where 99 and 100 would hide a difference. */
export const sayChance = p => (p >= 0.9995 ? "100%" : p >= 0.985 ? `${(Math.floor(1000 * p) / 10).toFixed(1)}%` : p > 0 && p < 0.005 ? "0%" : `${Math.round(100 * p)}%`);

export const ERROR_NAMES = { hood: "Hood angle", heading: "Aim", wheel: "Flywheel speed", ball: "Ball to ball", spot: "Robot's position", hive: "HIVE's position", air: "Drag and lift", speed: "Speed reading", turn: "Turn reading", release: "Release time" };
export const ERROR_KEYS = { hood: "eHood", heading: "eHead", wheel: "eRpm", ball: "eSpd", spot: "ePos", hive: "eField", air: "eAero", speed: "eVel", turn: "eRot", release: "eTime" };

/* kind: bands of the chance, steps of a number, or names. */
export const LAYERS = {
  chance: { label: "Chance", kind: "chance" },
  hood: { label: "Hood", kind: "steps", at: AT.hood, unit: "°", steps: [2, 5, 10] },
  rpm: { label: "Flywheel", kind: "steps", at: AT.rpm, unit: " rpm", steps: [100, 200, 250, 500, 1000] },
  time: { label: "Flight time", kind: "steps", at: AT.time, unit: " s", steps: [0.05, 0.1, 0.2, 0.5], digits: 1 },
  error: { label: "Biggest error", kind: "names", at: AT.error },
  pace: { label: "Time per TIP", kind: "steps", unit: " s", steps: [2, 5, 10, 20, 60], fast: true },
  both: { label: "Works both ways", kind: "chance", after: true },
};
export const SECTION_LAYERS = { plan: ["chance", "hood", "rpm", "time", "error"], match: ["pace", "both", "chance"] };

const DARK = { 3: [16, 185, 129], 2: [250, 204, 21], 1: [249, 115, 22] }, LIGHT = { 3: [5, 150, 105], 2: [202, 138, 4], 1: [234, 88, 12] };
export const levelColor = l => (prefs.theme === "dark" ? DARK : LIGHT)[l];
/* Even steps of lightness from deep blue to pale yellow, so more always looks brighter. */
const RAMP = [[49, 54, 149], [45, 95, 178], [33, 136, 176], [44, 170, 146], [122, 198, 104], [199, 219, 91], [253, 240, 150]];
export const rampColor = f => { const x = Math.min(Math.max(f, 0), 1) * (RAMP.length - 1), i = Math.min(Math.floor(x), RAMP.length - 2); return RAMP[i].map((v, k) => Math.round(v + (x - i) * (RAMP[i + 1][k] - v))); };
export const NAME_COLORS = { hood: [244, 162, 89], heading: [167, 139, 250], wheel: [248, 113, 113], ball: [251, 191, 36], spot: [56, 189, 248], hive: [148, 163, 184], air: [52, 211, 153], speed: [45, 212, 191], turn: [232, 121, 249], release: [163, 230, 53] };
export const BETTER = [56, 189, 248], WORSE = [249, 115, 22];

/* ---------- reading the maps ---------- */
/* The lowest chance over every ball, and over both tilts when asked. */
export function chanceGrid(maps, after = false) {
  const keys = Object.keys(maps).filter(k => after || !k.endsWith("+")), first = maps[keys[0]], out = new Float32Array(first.n * first.n).fill(Infinity);
  for (const k of keys) { const d = maps[k].data; for (let i = 0; i < out.length; i++) { const p = d[i * PER]; out[i] = p === p ? Math.min(out[i], p) : NaN; } }
  return { xs: first.xs, n: first.n, v: out };
}
/* A map's value between its spots, from the four around it. Ones with no value are left out. */
export function between({ xs, n, v }, x, y) {
  const step = xs[1] - xs[0], fx = Math.min(Math.max((x - xs[0]) / step, 0), n - 1), fy = Math.min(Math.max((y - xs[0]) / step, 0), n - 1);
  const i = Math.min(Math.floor(fx), n - 2), j = Math.min(Math.floor(fy), n - 2), u = fx - i, w = fy - j;
  let sum = 0, all = 0;
  for (const [a, b, k] of [[i, j, (1 - u) * (1 - w)], [i + 1, j, u * (1 - w)], [i, j + 1, (1 - u) * w], [i + 1, j + 1, u * w]]) { const q = v[b * n + a]; if (q === q && k > 0) { sum += k * q; all += k; } }
  return all ? sum / all : NaN;
}
/* The map that stands for the ball picked. Right after a change, the maps on show can still be the old ball's. */
export const oneMap = maps => maps[state.vals.ball] || maps.pollen || Object.values(maps)[0];
/* The numbers a steps layer shows. */
export function valueGrid(maps, layer) {
  const m = oneMap(maps), out = new Float32Array(m.n * m.n);
  if (layer !== LAYERS.pace) for (let i = 0; i < out.length; i++) out[i] = m.data[i * PER + layer.at];
  else {
    const c = chanceGrid(maps).v;
    for (let i = 0; i < out.length; i++) out[i] = tipTime(c[i], m.xs[i % m.n], m.xs[Math.floor(i / m.n)]);
  }
  return { xs: m.xs, n: m.n, v: out };
}

/* ---------- the match ---------- */
/* Weight of one ball: an even mix when shooting both. */
export const ballGrams = maps => { const P = ["pollen", "nectar"].filter(k => maps[k]).map(k => maps[k].P.ballM); return P.reduce((a, b) => a + b, 0) / P.length; };
const load = () => Math.min(state.vals.burstN, MAX_BALLS);
let grams = 24.9;
export const useGrams = g => { grams = g; };
/* Seconds from one load to the next: pick up, drive over, shoot, drive back. */
function loadTime(x, y) {
  const v = state.vals, [lx, ly] = LOADING[v.hive];
  return v.reload + 2 * Math.hypot(x - lx, y - ly) / v.driveSpeed + (load() - 1) * v.burstGap;
}
/* Seconds per TIP from a spot, on average. already: grams in the CELL to begin with. */
export function tipTime(chance, x, y, already = 0) {
  if (!(chance >= 0.2)) return NaN;
  return ballsToTip(grams, already) / (load() * chance) * loadTime(x, y);
}
export { levelOf };
