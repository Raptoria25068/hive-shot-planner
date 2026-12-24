/* What if: one setting tried across its range, for the whole field and for where the robot is. */
import { button, h, numberBox } from "./controls.js";
import { bands, chart, fineStep } from "./charts.js";
import { sayChance } from "./layers.js";
import { sayPlace } from "./field.js";
import { BASICS, engineSettings, GROUPS, MOST_RPM, show, unitOf, valueOf } from "./settings.js";
import { CORES, dropTrials, tryValues } from "./solver.js";
import { prefs, savePrefs, set, state } from "./store.js";

/* The useful part of a wide range. */
const SPAN = { inertia: [0.5, 20], burstGap: [0, 1], gear: [0.4, 1.6], speed: [0, 80], rot: [0, 180], rpmTop: [2000, 8000], rpmAt: [1500, 6000], launchH: [6, 28], ballD: [2.4, 4], ballM: [15, 60], cd: [0.2, 0.9], lift: [0, 1.2], eff: [50, 100], eHood: [0, 3], eHead: [0, 3], eRpm: [0, 200], eSpd: [0, 8], ePos: [0, 4] };
const HAS = f => f.kind === "number" && !(f.when && !f.when(state.vals)) && !f.needs?.(state.vals);
const lists = () => [["Robot", BASICS.filter(HAS)], ...GROUPS.filter(g => !g.hidden).map(g => [g.title, g.fields.filter(HAS)])].filter(l => l[1].length);
const NAMES = { eHood: "Hood angle off by", eHead: "Aim off by", eRpm: "Flywheel speed off by", eSpd: "Ball to ball change", ePos: "Robot's position off by", eField: "HIVE's position off by", eAero: "Drag and lift off by" };
const nameOf = f => NAMES[f.k] || f.label;

/* What a team can turn, bend or type in after the robot is built. Only these get a tip. */
const TUNABLE = new Set(["hoodLo", "hoodHi", "hoodAt", "rpmTop", "rpmAt", "compression", "topRatio"]);

let host = null, f = null, span = [0, 1], field = new Map(), here = new Map(), hovered = null, main = null, small = null, say = null, use = null, box = null, nowText = null, key = "", rest = 0;
export function openWhatIf(el) { host = el; draw(); }
export function ask(k) { prefs.ask = k; savePrefs(); }

const settingOf = x => ({ ...state.vals, [f.k]: x });
const now = () => valueOf(f, state.vals);
const round = v => Math.round(v * 1e4) / 1e4;
/* Everything the curves depend on, so picking a new value of the setting itself keeps them. */
const curveKey = () => JSON.stringify([f.k, { ...state.vals, [f.k]: 0 }, state.spot, span]);
const isSpeed = () => f.k === "rpmTop" || f.k === "rpmAt";
const whole = () => f.step >= 1 && !f.unit;
const fine = () => (whole() ? f.step : fineStep(span[1] - span[0], f.step));
const snap = v => { const s = fine(); return round(Math.round(v / s) * s); };
/* Values to work out, in order: yours, then a rough curve across the whole range, then the gaps halved until it's smooth. */
const ROUGH = 12;
function values() {
  const [lo, hi] = span, out = new Set([now()]), most = whole() ? hi - lo : CORES >= 8 ? 48 : 24, far = v => Math.abs(v - now());
  const first = Math.min(ROUGH, most), steps = [Math.ceil(first / 4), Math.ceil(first / 2)];
  for (let n = first; n <= most; n *= 2) steps.push(n);
  for (const n of steps) Array.from({ length: n + 1 }, (_, i) => Math.min(hi, Math.max(lo, snap(lo + (hi - lo) * i / n)))).sort((a, b) => far(a) - far(b)).forEach(v => out.add(v));
  return [...out];
}
/* field: value -> [value, Guaranteed, Likely, Possible] as shares of the field. here: value -> [value, chance from the robot's spot]. */
const done = rows => [...rows.values()].sort((a, b) => a[0] - b[0]);
/* The row at any value: worked out, or between the two next to it. */
function rowAt(rows, v) {
  if (rows.has(v)) return rows.get(v);
  const all = done(rows), b = all.findIndex(r => r[0] > v);
  if (b < 1) return null;
  const p = all[b - 1], q = all[b], t = (v - p[0]) / (q[0] - p[0]);
  return p.map((a, i) => a + t * (q[i] - a));
}
const text = (v, q = f) => { const u = unitOf(q, prefs.cm).replace("± ", ""); return show(q, v, prefs.cm) + (u && !u.startsWith("°") && u !== "%" ? " " : "") + u; };
const good = r => r[1] + r[2];

export function draw() {
  if (!host) return;
  const all = lists(), known = all.flatMap(l => l[1]);
  f = known.find(q => q.k === prefs.ask) || known[0];
  let [lo, hi] = SPAN[f.k] || [f.lo, f.hi];
  // A flywheel speed stops where the motor does.
  if (isSpeed()) { hi = Math.min(hi, Math.ceil(MOST_RPM(state.vals) / 100) * 100); lo = Math.min(lo, hi / 3); }
  // The hood's lowest angle stays under its highest.
  if (f.k === "hoodLo") hi = Math.min(hi, state.vals.hoodHi);
  if (f.k === "hoodHi") lo = Math.max(lo, state.vals.hoodLo);
  span = [Math.min(lo, now()), Math.max(hi, now())];
  nowText = null;
  const list = h("div", { class: "list" }, h("div", { class: "part-head" }, h("h2", {}, "What if")), h("div", { style: "padding:0 4px 20px" }, all.map(([title, fields]) => [h("div", { class: "label" }, title), fields.map(q => {
    const n = h("span", { class: "num" }, text(valueOf(q, state.vals), q));
    if (q === f) nowText = n;
    return h("button", { type: "button", "aria-current": q === f ? "true" : null, onclick: () => { ask(q.k); draw(); } }, nameOf(q), n);
  })])));
  hovered = null;
  const mark = ({ g, X, ink }) => { g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(now()), 8); g.lineTo(X(now()), g.h - 24); g.stroke(); };
  const dot = ({ g, X, Y, at, ink }, rows, y, color) => { const r = at !== null && rowAt(rows, at); if (r) { g.beginPath(); g.arc(X(at), Y(y(r)), 4.5, 0, 7); g.fillStyle = color; g.fill(); g.strokeStyle = ink; g.lineWidth = 1.5; g.stroke(); } };
  const shared = { x: span, y: [0, 1], say: v => text(v), sayY: v => `${Math.round(100 * v)}%`, snap, step: fine(), now, pick: v => set(f.k, v), over };
  main = chart({ ...shared, label: `${nameOf(f)}, and the share of the field you can score from`, draw: p => { bands(p, done(field)); mark(p); dot(p, field, good, "#eab308"); } });
  small = chart({ ...shared, label: `${nameOf(f)}, and the chance from the robot's spot`, low: true, draw: p => {
    const { g, X, Y } = p; g.strokeStyle = "#3b82f6"; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath(); done(here).forEach(r => g.lineTo(X(r[0]), Y(r[1]))); g.stroke(); mark(p); dot(p, here, r => r[1], "#3b82f6");
  } });
  say = h("span", { class: "num" }); use = button("", () => { const b = best(); if (b) set(f.k, b[0]); }, { cls: "go" });
  box = numberBox(f, () => state.vals[f.k], v => set(f.k, v), { name: nameOf(f) });
  const top = host.querySelector(".list")?.scrollTop || 0;
  host.replaceChildren(h("div", { class: "split" }, list, h("div", {}, h("div", { class: "part-head", style: "padding:0 16px" }, h("h2", {}, nameOf(f)), box), h("div", { class: "charts" },
    h("div", { class: "say" }, say, use), h("h3", {}, "How much of the field you can score from"), main, h("h3", {}, `Chance with the robot at ${sayPlace(state.spot.x, state.spot.y)}`), small))));
  host.querySelector(".list").scrollTop = top;
  run();
}
function over(v) {
  hovered = v; main.show(v); small.show(v); tell();
  // Rest on a value and it's worked out exactly.
  clearTimeout(rest);
  if (v !== null && !field.has(v)) rest = setTimeout(() => solve([v], true), 90);
}
/* Fills in the curves. What's already known stays. */
function run() {
  const k = curveKey();
  if (k !== key) { field = new Map(); here = new Map(); key = k; }
  solve(values().filter(v => !field.has(v) || !here.has(v)));
  paint();
}
function solve(xs, next = false) {
  const jobs = [], back = [], fields = xs.map(() => []), spots = xs.map(() => []), into = field;
  xs.forEach((v, i) => { const sets = Object.values(engineSettings(settingOf(v))); sets.forEach(P => { jobs.push(P); back.push([i, sets.length]); }); });
  // With both balls, the worse one counts.
  const both = (parts, j, out, then) => { const [i, need] = back[j]; parts[i].push(out); if (parts[i].length === need && into === field) { then(xs[i], pick => Math.min(...parts[i].map(pick))); soon(); } };
  tryValues(jobs, state.spot, {
    onField: (j, out) => both(fields, j, out, (v, low) => { const at3 = low(p => p[3]), at2 = low(p => p[3] + p[2]) - at3; field.set(v, [v, at3, at2, low(p => 1 - p[0]) - at3 - at2]); }),
    onSpot: (j, out) => both(spots, j, out, (v, low) => here.set(v, [v, Math.max(0, low(p => p))])),
  }, (ROUGH + 2) * (back[0]?.[1] || 1), next);
}
const busy = () => values().some(v => !field.has(v) || !here.has(v));
function paint() { main.paint(); small.paint(); tell(); main.setAttribute("aria-busy", String(busy())); }
/* Answers can come many at a time. One repaint shows them all. */
let painting = 0;
function soon() { painting ||= requestAnimationFrame(() => { painting = 0; if (host) paint(); }); }
/* The value that covers the most field at Likely or better, that the motor can reach. The nearest one wins a tie. */
function best() {
  if (!TUNABLE.has(f.k) || busy()) return null;
  const most = isSpeed() ? MOST_RPM(state.vals) : Infinity, can = done(field).filter(r => r[0] <= most);
  if (!can.length) return null;
  const top = Math.max(...can.map(good));
  return can.filter(r => good(r) >= top - 0.004).sort((a, b) => Math.abs(a[0] - now()) - Math.abs(b[0] - now()))[0];
}
function tell() {
  const at = hovered ?? now(), r = rowAt(field, at), p = rowAt(here, at), b = best(), mine = field.get(now());
  say.textContent = r && p ? `${text(at)}: Likely or better from ${Math.round(100 * good(r))}% of the field, ${sayChance(p[1])} from here.` : "Working it out…";
  const gain = b && mine ? Math.round(100 * (good(b) - good(mine))) : 0;
  use.hidden = gain < 2;
  if (gain >= 2) use.textContent = `Use ${text(b[0])}: +${gain}% of the field`;
}
/* Follows a change from elsewhere. A new value of the setting on show moves the line and keeps the curves. */
export function refresh() {
  if (!host) return;
  if (f && curveKey() === key && now() >= span[0] && now() <= span[1]) { nowText.textContent = text(now()); box.paint(); run(); } else draw();
}
export const closeWhatIf = () => { clearTimeout(rest); dropTrials(); host = null; };
