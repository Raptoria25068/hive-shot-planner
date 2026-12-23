/* What if: one setting tried across its range, for the whole field and for where the robot is. */
import { button, h } from "./controls.js";
import { bands, chart } from "./charts.js";
import { sayChance } from "./layers.js";
import { sayPlace } from "./field.js";
import { BASICS, engineSettings, GROUPS, show, unitOf, valueOf } from "./settings.js";
import { dropTrials, tryValues } from "./solver.js";
import { prefs, savePrefs, set, state } from "./store.js";

/* The useful part of a wide range. */
const SPAN = { inertia: [0.5, 20], burstGap: [0, 1], gear: [0.4, 1.6], speed: [0, 80], rot: [0, 180], rpmTop: [2000, 8000], rpmAt: [1500, 6000], launchH: [6, 28], ballD: [2.4, 4], ballM: [15, 60], cd: [0.2, 0.9], lift: [0, 1.2], eff: [50, 100], eHood: [0, 3], eHead: [0, 3], eRpm: [0, 200], eSpd: [0, 8], ePos: [0, 4] };
const HAS = f => f.kind === "number" && !(f.when && !f.when(state.vals)) && !f.needs?.(state.vals);
const lists = () => [["Robot", BASICS.filter(HAS)], ...GROUPS.filter(g => !g.hidden).map(g => [g.title, g.fields.filter(HAS)])].filter(l => l[1].length);
const NAMES = { eHood: "Hood angle off by", eHead: "Aim off by", eRpm: "Flywheel speed off by", eSpd: "Ball to ball change", ePos: "Robot's position off by", eField: "HIVE's position off by", eAero: "Drag and lift off by" };
const nameOf = f => NAMES[f.k] || f.label;

let host = null, f = null, rows = [], hovered = null, main = null, small = null, say = null, use = null, key = "";
export function openWhatIf(el) { host = el; draw(); }
export function ask(k) { prefs.ask = k; savePrefs(); }

const settingOf = x => ({ ...state.vals, [f.k]: x });
/* Values to try: at most 13, each on a step of the setting, with the current one among them. */
function values() {
  let [lo, hi] = SPAN[f.k] || [f.lo, f.hi];
  const now = valueOf(f, state.vals);
  lo = Math.min(lo, now); hi = Math.max(hi, now);
  const whole = f.step >= 1 && hi - lo <= 12, n = whole ? hi - lo : 11, out = new Set([now]);
  for (let i = 0; i <= n; i++) out.add(Math.min(hi, Math.max(lo, Math.round((lo + (hi - lo) * i / n) / f.step) * f.step)));
  return [...out].map(v => Math.round(v * 1e4) / 1e4).sort((a, b) => a - b);
}
const text = (v, q = f) => { const u = unitOf(q, prefs.cm).replace("± ", ""); return show(q, v, prefs.cm) + (u && !u.startsWith("°") && u !== "%" ? " " : "") + u; };

export function draw() {
  if (!host) return;
  const all = lists(), known = all.flatMap(l => l[1]);
  f = known.find(q => q.k === prefs.ask) || known[0];
  const list = h("div", { class: "list" }, h("div", { class: "part-head" }, h("h2", {}, "What if")), h("div", { style: "padding:0 4px 20px" }, all.map(([title, fields]) => [h("div", { class: "label" }, title), fields.map(q =>
    h("button", { type: "button", "aria-current": q === f ? "true" : null, onclick: () => { ask(q.k); draw(); } }, nameOf(q), h("span", { class: "num" }, text(valueOf(q, state.vals), q))))])));
  const xs = values(), x = [xs[0], xs.at(-1)], now = () => valueOf(f, state.vals);
  rows = xs.map(v => [v]); hovered = null;
  const done = () => rows.filter(r => r.length > 1);
  const mark = ({ g, X, ink }) => { g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(now()), 8); g.lineTo(X(now()), g.h - 24); g.stroke(); };
  const nearest = v => done().reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a), done()[0]);
  const over = v => { hovered = v === null ? null : nearest(v)?.[0] ?? null; tell(); }, pick = v => { const r = nearest(v); if (r) set(f.k, r[0]); };
  main = chart({ label: `Share of the field you can score from, by ${nameOf(f)}`, x, y: [0, 1], say: v => text(v), sayY: v => `${Math.round(100 * v)}%`, pick, over, draw: p => { bands(p, done()); mark(p); } });
  small = chart({ label: `Chance from the robot's spot, by ${nameOf(f)}`, x, y: [0, 1], say: v => text(v), sayY: v => `${Math.round(100 * v)}%`, low: true, pick, over, draw: p => {
    const { g, X, Y } = p; g.strokeStyle = "#3b82f6"; g.lineWidth = 2; g.beginPath(); done().forEach(r => g.lineTo(X(r[0]), Y(Math.max(r[4], 0)))); g.stroke();
    g.fillStyle = "#3b82f6"; done().forEach(r => { g.beginPath(); g.arc(X(r[0]), Y(Math.max(r[4], 0)), 2.5, 0, 7); g.fill(); }); mark(p);
  } });
  say = h("span", { class: "num" }); use = button("", () => { const b = best(); if (b) set(f.k, b[0]); }, { cls: "go" });
  const top = host.querySelector(".list")?.scrollTop || 0;
  host.replaceChildren(h("div", { class: "split" }, list, h("div", {}, h("div", { class: "part-head", style: "padding:0 16px" }, h("h2", {}, nameOf(f))), h("div", { class: "charts" },
    h("div", { class: "say" }, say, use), h("h3", {}, "How much of the field you can score from"), main, h("h3", {}, `Chance with the robot at ${sayPlace(state.spot.x, state.spot.y)}`), small))));
  host.querySelector(".list").scrollTop = top;
  tell(); run(xs);
}
function run(xs) {
  key = JSON.stringify([state.vals, state.spot]);
  const jobs = [], back = [], now = valueOf(f, state.vals), far = i => Math.abs(xs[i] - now);
  // Your own setting first, then outward.
  [...xs.keys()].sort((a, b) => far(a) - far(b)).forEach(i => { const v = xs[i], sets = Object.values(engineSettings(settingOf(v))); sets.forEach(P => { jobs.push(P); back.push([i, sets.length]); }); });
  const parts = xs.map(() => []);
  tryValues(jobs, state.spot, (j, out) => {
    const [i, need] = back[j];
    parts[i].push(out);
    if (parts[i].length < need) return;
    const low = k => Math.min(...parts[i].map(p => p.cover[k])), at3 = low(3), at2 = Math.min(...parts[i].map(p => p.cover[3] + p.cover[2])) - at3, at1 = Math.min(...parts[i].map(p => 1 - p.cover[0])) - at3 - at2;
    rows[i] = [xs[i], at3, at2, at1, Math.min(...parts[i].map(p => p.chance))];
    main.paint(); small.paint(); tell();
  });
}
/* The value that covers the most field at Likely or better. The nearest one wins a tie. */
function best() {
  const done = rows.filter(r => r.length > 1), now = valueOf(f, state.vals), score = r => r[1] + r[2];
  if (done.length < rows.length) return null;
  const top = Math.max(...done.map(score));
  return done.filter(r => score(r) >= top - 0.004).sort((a, b) => Math.abs(a[0] - now) - Math.abs(b[0] - now))[0];
}
function tell() {
  const now = valueOf(f, state.vals), at = hovered ?? now, r = rows.find(q => q[0] === at && q.length > 1), b = best();
  say.textContent = r ? `${text(at)}: Likely or better from ${Math.round(100 * (r[1] + r[2]))}% of the field, ${sayChance(Math.max(r[4], 0))} from here.` : "Working it out…";
  const gain = b && Math.round(100 * (b[1] + b[2] - (rows.find(q => q[0] === now)?.slice(1, 3).reduce((p, q) => p + q, 0) ?? 0)));
  use.hidden = !b || gain < 2;
  if (b) use.textContent = `Use ${text(b[0])}: +${gain}% of the field`;
}
/* Redraws after a change from elsewhere, or the pick of a new value. */
export function refresh() { if (host && key !== JSON.stringify([state.vals, state.spot])) draw(); }
export const closeWhatIf = () => { dropTrials(); host = null; };
