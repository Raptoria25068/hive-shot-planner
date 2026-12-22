/* Test shots: measure a few, and fit the shooter and the air to them. */
import { predictShot, FIT_RANGE, launch, fly, ballCtx, MAX_POINTS, IN, DEG } from "../engine/index.js";
import { button, closeFloat, h, iconButton, numberBox, segmented, toast, help } from "./controls.js";
import { chart } from "./charts.js";
import { engineSettings, inches } from "./settings.js";
import { askScout } from "./solver.js";
import { change, prefs, state } from "./store.js";

const COL = { hood: { label: "Hood", unit: "°", def: 45, lo: 0, hi: 90, step: 1 }, rpm: { label: "Flywheel", unit: "rpm", def: 3000, lo: 100, hi: 12000, step: 50 },
  dist: { label: "Wall distance", unit: "in", def: 60, lo: 1, hi: 400, step: 1, empty: true }, measured: { label: "Measured", unit: "in", def: 0, lo: 0.1, hi: 600, step: 0.5, empty: true, ghost: "" } };
const KEYS = [["eff", "Speed passed to the ball", "%", 1], ["cd", "Drag", "", 2], ["lift", "Backspin lift", "", 2], ["hoodOffset", "Hood angle reading", "°", 1]];
let host = null, fitKeys = KEYS.map(k => k[0]), result = null, arcs = null;
const P = () => Object.values(engineSettings(state.vals))[0];
const usable = s => s.measured > 0 && s.rpm > 0 && (s.kind === "floor" || s.dist > 0);
const edit = (i, k, v) => change(s => { s.shots[i][k] = v; }, `shot ${i} ${k}`);

export function openTests(el) { host = el; result = null; draw(); }
export const closeTests = () => { host = null; };

function draw() {
  const settings = P(), rows = state.shots.map((s, i) => {
    const model = h("td", { class: "num" }), off = h("td", { class: "num" });
    const cell = k => h("td", {}, numberBox(COL[k], () => state.shots[i][k], v => edit(i, k, v), { name: `${COL[k].label}, shot ${i + 1}` }));
    const el = h("tr", {}, cell("hood"), cell("rpm"), h("td", {}, segmented(`Where shot ${i + 1} is measured`, [["floor", "Floor"], ["wall", "Wall"]], s.kind, v => { change(q => { q.shots[i].kind = v; if (v === "wall") q.shots[i].dist ??= 60; }); draw(); })),
      cell("dist"), cell("measured"), model, off, h("td", {}, iconButton("close", "Remove this shot", () => { change(q => { q.shots.splice(i, 1); }); result = null; draw(); })));
    if (s.kind === "floor") { const b = el.children[3].firstChild; b.input.disabled = true; b.dataset.off = "1"; b.style.opacity = ".35"; b.title = "Only for shots at a wall"; }
    el.paint = () => { const q = state.shots[i], can = q.kind === "floor" || q.dist > 0, m = can ? predictShot(settings, q) : NaN; model.textContent = Number.isFinite(m) && m > -20 ? inches(m, prefs.cm) : "–"; off.textContent = usable(q) && Number.isFinite(m) ? (m - q.measured >= 0 ? "+" : "−") + inches(Math.abs(m - q.measured), prefs.cm) : ""; };
    el.paint();
    return el;
  });
  const table = h("table", {}, h("thead", {}, h("tr", {}, ["Hood", "Flywheel", "Hits the", "Wall distance", "Measured", "Planner says", "Off by", ""].map((t, i) => h("th", { class: i === 5 || i === 6 ? "num" : null }, t)))), h("tbody", {}, rows));
  paintRows = () => { rows.forEach(r => r.paint()); arcs.paint(); };
  arcs = arcChart(settings);
  const n = state.shots.filter(usable).length, need = fitKeys.length + 1;
  const go = button("Match my shooter", run, { cls: "go big" });
  if (!fitKeys.length || n < need) { go.setAttribute("aria-disabled", "true"); go.title = fitKeys.length ? `Fitting ${fitKeys.length} needs ${need} measured shots. You have ${n}.` : "Pick something to fit"; }
  host.replaceChildren(h("div", { class: "part-head", style: "padding:0 16px" }, h("h2", {}, "Test shots")), h("div", { class: "tests" },
    h("p", {}, "Every shooter is a little different. Shoot a few balls away from the HIVE, measure where they go, and the planner will match yours. Measure from where the ball leaves the shooter: along the floor to where it first lands, or up a wall to the middle of the ball."),
    h("div", { class: "scroll" }, table),
    h("div", { class: "bar" }, button("Add a shot", () => { change(q => { q.shots.push({ hood: 50, rpm: 3000, kind: "floor", dist: null, measured: null }); }); draw(); }),
      button("Clear measurements", () => { change(q => { for (const s of q.shots) s.measured = null; }); result = null; draw(); })),
    h("div", { class: "checks" }, h("span", { class: "mute" }, "Adjust"), KEYS.map(([k, name]) => h("label", {}, h("input", { type: "checkbox", checked: fitKeys.includes(k), onchange: e => { fitKeys = KEYS.map(q => q[0]).filter(q => (q === k ? e.target.checked : fitKeys.includes(q))); draw(); } }), name)), help("Use a mix of low and high hood angles, and at least two shots at a wall. With few shots, fit only the first two."), go),
    result ? outcome(settings) : null, h("h3", { style: "font-size:14px;margin:20px 0 6px" }, "What the planner expects"), arcs));
}
let paintRows = () => {};
export const refreshTests = whole => { if (!host) return; if (whole) { result = null; draw(); } else { paintRows(); const n = state.shots.filter(usable).length; if ((n > fitKeys.length) === !!host.querySelector(".go[aria-disabled]") && !host.contains(document.activeElement?.closest("table"))) draw(); else enableFit(n); } };
function enableFit(n) { const go = host.querySelector(".btn.go.big"); if (go && fitKeys.length && n > fitKeys.length) { go.removeAttribute("aria-disabled"); go.title = ""; } }

async function run() {
  const shots = state.shots.filter(usable).map(s => ({ ...s }));
  try { result = await askScout({ type: "fit", P: P(), shots, keys: fitKeys }); if (host) draw(); } catch { toast("The fit didn't work. Check the measurements."); }
}
const pinned = (k, v) => { const [a, b] = FIT_RANGE[k]; return v - a < 0.002 * (b - a) || b - v < 0.002 * (b - a); };
function outcome(settings) {
  const r = result, stuck = KEYS.filter(([k]) => k in r.values && pinned(k, r.values[k])), hood = r.values.hoodOffset;
  const lower = h("input", { type: "checkbox", checked: true });
  return h("section", { style: "margin:12px 0 4px" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", { class: "num" }, "Now"), h("th", { class: "num" }, "Yours"))),
    h("tbody", {}, KEYS.filter(([k]) => k in r.values).map(([k, name, u, d]) => h("tr", {}, h("td", {}, name), h("td", { class: "num" }, (k === "hoodOffset" ? 0 : settings[k]).toFixed(d) + u), h("td", { class: "num" }, h("b", {}, r.values[k].toFixed(d) + u)))))),
    h("p", { style: "margin:8px 0" }, `With these, the planner lands ${inches(r.rms, prefs.cm)} from your shots on average. `, r.rms > 3 ? h("span", { class: "warn" }, "That's a lot. Check the height the ball leaves at, and the shots that are furthest off.") : null),
    stuck.length ? h("p", { class: "warn", style: "margin:8px 0" }, `${stuck.map(q => q[1]).join(" and ")} went as far as it can go, so something doesn't add up. Check the measurements before you use these.`) : null,
    Math.abs(hood || 0) >= 0.5 ? h("p", { class: "warn", style: "margin:8px 0" }, `Your hood is really ${Math.abs(hood).toFixed(1)}° ${hood > 0 ? "higher" : "lower"} than it reads. Fix its zero, or set it ${Math.abs(hood).toFixed(1)}° ${hood > 0 ? "lower" : "higher"} than the planner says.`) : null,
    h("div", { class: "checks" }, h("label", {}, lower, "Also set drag and lift to ± 5%"), button("Use these", () => {
      change(s => { for (const [k, , , d] of KEYS) if (k in r.values && k !== "hoodOffset") s.vals[k] = Number(r.values[k].toFixed(d + 1)); if (lower.checked) s.vals.eAero = 5; });
      result = null; closeFloat(); draw(); toast("The planner now matches your shooter");
    }, { cls: "go big" })));
}

function arcChart(settings) {
  const c = ballCtx({ ...settings, exitFwd: 0, exitLat: 0 }), list = () => state.shots.map(s => {
    const path = new Float64Array(3 * MAX_POINTS), t = fly(c, launch(c, { cx: 0, cy: 0, vrx: 0, vry: 0, om: 0 }, s.hood * DEG, s.rpm * c.vPerRpm, 0, false), "floor", { path });
    return { s, pts: Array.from({ length: t.n + 1 }, (_, i) => [path[3 * i] / IN, path[3 * i + 2] / IN]) };
  });
  const all = list(), k = prefs.cm ? 2.54 : 1, far = Math.max(60, ...all.flatMap(a => [a.pts.at(-1)[0], a.s.dist || 0])) * 1.05, high = Math.max(40, ...all.flatMap(a => a.pts.map(p => p[1]))) * 1.08;
  return chart({ label: "The path of each test shot, from the side", x: [0, far * k], y: [0, high * k], low: false, sayY: v => String(Math.round(v)), say: v => String(Math.round(v)), draw: ({ g, X, Y, mute, ink }) => {
    for (const { s, pts } of list()) {
      const stop = s.kind === "wall" && s.dist ? pts.findIndex(p => p[0] > s.dist) : -1, shown = stop > 0 ? pts.slice(0, stop + 1) : pts;
      if (stop > 0) { const [a, b] = pts.slice(stop - 1), f = (s.dist - a[0]) / (b[0] - a[0]); shown[stop] = [s.dist, a[1] + f * (b[1] - a[1])]; }
      g.strokeStyle = mute; g.lineWidth = 1.25; g.beginPath(); shown.forEach(p => g.lineTo(X(p[0] * k), Y(p[1] * k))); g.stroke();
      if (stop > 0) { g.strokeStyle = ink; g.globalAlpha = 0.35; g.lineWidth = 2; g.beginPath(); g.moveTo(X(s.dist * k), Y(0)); g.lineTo(X(s.dist * k), Y((shown.at(-1)[1] + 8) * k)); g.stroke(); g.globalAlpha = 1; }
      if (usable(s)) { g.fillStyle = "#f59e0b"; g.beginPath(); g.arc(X((s.kind === "wall" ? s.dist : s.measured) * k), Y((s.kind === "wall" ? s.measured : settings.ballD / 2) * k), 4.5, 0, 7); g.fill(); }
    }
  } });
}
