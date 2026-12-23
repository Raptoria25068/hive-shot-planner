/* What the page remembers: settings, the robot's spot and the test shots, with undo, presets and
   share links. Everything stays in this browser. */
import { KEEP_OUTS } from "../engine/index.js";
import { cleanAll, changed, defaults, FIELDS, tipped, valueOf } from "./settings.js";
import { fromOld, fromOldSaved } from "./legacy.js";

const KEY = "hive-planner-v3", PRESETS = "hive-planner-presets-v3", PREFS = "hive-planner-prefs-v3";
const load = (key, other = null) => { try { return JSON.parse(localStorage.getItem(key)) ?? other; } catch { return other; } };
const save = (key, x) => { try { localStorage.setItem(key, JSON.stringify(x)); } catch { /* private window or full */ } };

const START = { x: 60, y: 24 };
const EMPTY = [[45, 2500, "floor"], [55, 2800, "floor"], [65, 3000, "floor"], [70, 3400, "floor"], [45, 3200, "wall"], [60, 3400, "wall"]]
  .map(([hood, rpm, kind]) => ({ hood, rpm, kind, dist: kind === "wall" ? 60 : null, measured: null }));
const spotOf = p => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: Math.min(Math.max(p.x, 0), 144), y: Math.min(Math.max(p.y, 0), 144) } : null);
const numOr = (x, other) => { const n = x === "" || x === null || x === undefined ? NaN : Number(x); return Number.isFinite(n) ? n : other; };
const cleanShots = list => (Array.isArray(list) ? list : []).slice(0, 60).filter(s => s && typeof s === "object").map(s => ({
  hood: numOr(s.hood, 45), rpm: numOr(s.rpm, 3000), kind: s.kind === "wall" ? "wall" : "floor", dist: numOr(s.dist, null), measured: numOr(s.measured, null),
}));

function start() {
  const now = load(KEY);
  if (now) return { vals: { ...defaults(), ...cleanAll(now.vals) }, spot: spotOf(now.spot) || START, shots: cleanShots(now.shots ?? EMPTY) };
  const old = load("hive-planner-v2"), shots = load("hive-planner-shots");
  return { vals: old ? fromOldSaved(old) : defaults(), spot: spotOf(load("hive-planner-pin")) || START, shots: shots ? cleanShots(shots) : EMPTY };
}
export const state = start();
const prefs0 = load(PREFS, {});
export const prefs = {
  theme: prefs0.theme === "light" ? "light" : "dark", cm: prefs0.cm === true || load("hive-planner-prefs", {}).units === "cm", center: prefs0.center === true,
  section: ["plan", "whatif", "match", "shots"].includes(prefs0.section) ? prefs0.section : "plan", layer: typeof prefs0.layer === "string" ? prefs0.layer : "chance",
  matchLayer: typeof prefs0.matchLayer === "string" ? prefs0.matchLayer : "pace", open: Array.isArray(prefs0.open) ? prefs0.open.filter(x => typeof x === "string") : [], ask: typeof prefs0.ask === "string" ? prefs0.ask : "launchH",
};
export const savePrefs = () => save(PREFS, prefs);

/* ---------- where the robot fits ---------- */
/* Where a robot this size can't be: walls as an inset, and boxes [x0, y0, x1, y1] in inches. */
export const keepOutBoxes = size => KEEP_OUTS.map(([x, y, w, d]) => [x - w / 2 - size / 2, y - d / 2 - size / 2, x + w / 2 + size / 2, y + d / 2 + size / 2]);
/* The nearest place a robot fits. */
export function fits(x, y, size = valueOf(FIELDS.robotSize, state.vals)) {
  const R = size / 2, in_ = v => Math.min(Math.max(v, R), 144 - R);
  x = in_(x); y = in_(y);
  for (let i = 0; i < 4; i++) for (const [x0, y0, x1, y1] of keepOutBoxes(size)) {
    if (x <= x0 || x >= x1 || y <= y0 || y >= y1) continue;
    const ways = [[x - x0, x0, y], [x1 - x, x1, y], [y - y0, x, y0], [y1 - y, x, y1]].filter(w => in_(w[1]) === w[1] && in_(w[2]) === w[2]).sort((a, b) => a[0] - b[0]);
    if (ways.length) [, x, y] = ways[0];
  }
  return { x, y };
}
/* Keeps the robot somewhere it fits, on a hundredth of an inch. */
function settle(s) { const p = fits(s.spot.x, s.spot.y), r = v => Math.round(v * 100) / 100; s.spot = { x: r(p.x), y: r(p.y) }; }
settle(state);

/* ---------- changes and undo ---------- */
const listeners = [];
export const onChange = fn => listeners.push(fn);
const copy = () => JSON.stringify(state);
const past = [], future = [];
let lastTag = null, lastAt = 0, held = false;
let saving = 0;
const keep = () => { saving = 0; save(KEY, state); };
const tell = what => { saving ||= setTimeout(keep, 250); for (const fn of listeners) fn(what); };

if (typeof addEventListener === "function") addEventListener("pagehide", () => saving && keep());

/* Every change goes through here. Changes with the same tag made in one go undo together. So does
   everything between startRun and endRun, however long a drag pauses. */
export function change(fn, tag = null) {
  const before = copy(), was = { vals: JSON.stringify(state.vals), spot: JSON.stringify(state.spot) };
  fn(state); settle(state);
  if (copy() === before) return;
  const now = Date.now();
  if (!tag || tag !== lastTag || (!held && now - lastAt > 900)) { past.push(before); if (past.length > 200) past.shift(); }
  lastTag = tag; lastAt = now; future.length = 0;
  tell({ vals: JSON.stringify(state.vals) !== was.vals, spot: JSON.stringify(state.spot) !== was.spot });
}
export const startRun = () => { lastTag = null; held = true; };
export const endRun = () => { lastTag = null; held = false; };
export const canUndo = () => past.length > 0, canRedo = () => future.length > 0;
function step(from, to) {
  if (!from.length) return;
  to.push(copy()); Object.assign(state, JSON.parse(from.pop())); lastTag = null;
  tell({ vals: true, spot: true, whole: true });
}
export const undo = () => step(past, future), redo = () => step(future, past);

export const set = (k, x) => change(s => { s.vals[k] = cleanAll({ [k]: x })[k]; }, "set " + k);
export const setAll = vals => change(s => { s.vals = { ...defaults(), ...cleanAll(vals) }; });
export const tipHive = () => change(s => { s.vals = tipped(s.vals); });

/* ---------- presets ---------- */
export function presets() {
  const mine = load(PRESETS);
  if (mine && typeof mine === "object") return { ...mine };
  const old = load("hive-planner-presets", {}), out = {};
  for (const [name, cfg] of Object.entries(old)) out[name] = changed(fromOld(cfg).vals);
  if (Object.keys(out).length) save(PRESETS, out);
  return out;
}
export const savePreset = name => save(PRESETS, { ...presets(), [name]: changed(state.vals) });
export const deletePreset = name => { const all = presets(); delete all[name]; save(PRESETS, all); };

/* ---------- links and files ---------- */
const MAX_LINK = 4000;
const pack = x => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(x)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unpack = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0))));
export const shareLink = () => `${location.origin}${location.pathname}#plan=${pack({ set: changed(state.vals), at: [state.spot.x, state.spot.y] })}`;

/* Reads a link's #part. Returns { vals, spot, ask, lost } or null. #cfg= is the old kind. */
export function readLink(hash) {
  const m = String(hash).match(/#(plan|cfg)=([\w-]+)/);
  if (!m || m[2].length > MAX_LINK) return null;
  try {
    const d = unpack(m[2]);
    if (m[1] === "cfg") return { spot: null, ...fromOld(d) };
    return { vals: { ...defaults(), ...cleanAll(d.set) }, spot: Array.isArray(d.at) ? spotOf({ x: d.at[0], y: d.at[1] }) : null, ask: null, lost: [] };
  } catch { return null; }
}
export const settingsFile = () => JSON.stringify({ tool: "HIVE Shot Planner", version: 3, settings: state.vals, spot: state.spot, testShots: state.shots }, null, 1);
export function readFile(text) {
  const d = JSON.parse(text);
  if (d && d.version === 3) return { vals: { ...defaults(), ...cleanAll(d.settings) }, spot: spotOf(d.spot), shots: d.testShots ? cleanShots(d.testShots) : null, ask: null, lost: [] };
  const cfg = d && (d.values || d.settings || d);
  if (!cfg || typeof cfg !== "object" || !Object.keys(cfg).some(k => k in fromOldKeys)) throw new Error("not a settings file");
  return { spot: null, shots: null, ...fromOld(cfg) };
}
const fromOldKeys = { launchH: 1, wheelD: 1, hood: 1, rpm: 1, rpmCap: 1, hive: 1, raised: 1, ballType: 1, inertia: 1, eff: 1 };
export function open({ vals, spot, shots }) {
  change(s => { s.vals = vals; if (spot) s.spot = spot; if (shots) s.shots = shots; });
}
