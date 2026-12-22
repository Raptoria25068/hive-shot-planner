/* The field: its drawing, the map over it and the robot you drag. Inches from the red, audience-side
   corner; the audience is at the bottom. */
import { AT, ERRORS, KEEP_OUTS, LOADING, PER, WHYS } from "../engine/index.js";
import { $, css, fit, h } from "./controls.js";
import { BETTER, between, chanceGrid, LAYERS, LEVEL_KEYS, LEVEL_NAMES, levelColor, levelOf, NAME_COLORS, ERROR_NAMES, rampColor, sayChance, valueGrid, WORSE } from "./layers.js";
import { change, endRun, fits, keepOutBoxes, prefs, state } from "./store.js";
import { inches, valueOf, FIELDS } from "./settings.js";
import { shortWhy } from "./words.js";

const over = $("over"), view = { x: 0, y: 0, s: 1 };
let geom = null, maps = null, layer = LAYERS.chance, spot = null, before = null, ball = null, extras = [];
const X = x => view.x + x * view.s, Y = y => view.y + (144 - y) * view.s;
const rgb = (c, a = 1) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;
const TEAM = { red: "#e11d48", blue: "#3b5bfd" };

/* ---------- drawing the field ---------- */
function layout(g) {
  const room = 18, s = Math.min(g.w - 4, g.h - room - 4) / 144;
  Object.assign(view, { s, x: (g.w - 144 * s) / 2, y: Math.max(2, (g.h - room - 144 * s) / 2) });
}
function line(g, pts, close) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); if (close) g.closePath(); }
function box(g, x0, y0, x1, y1, color) { g.fillStyle = color; g.fillRect(X(x0), Y(y1), (x1 - x0) * view.s, (y1 - y0) * view.s); }
function honeycomb(g, x, y, r, color) {
  g.strokeStyle = color; g.lineWidth = Math.max(1, r * view.s * 0.16);
  g.beginPath(); g.arc(X(x), Y(y), r * view.s, 0, 7); g.stroke();
  g.beginPath();
  for (const k of [-0.45, 0.45]) { const d = r * view.s, e = d * Math.sqrt(1 - k * k); g.moveTo(X(x) - e, Y(y) + k * d); g.lineTo(X(x) + e, Y(y) + k * d); g.moveTo(X(x) + k * d, Y(y) - e); g.lineTo(X(x) + k * d, Y(y) + e); }
  g.stroke();
}
function drawGround() {
  const g = fit($("ground")), dark = prefs.theme === "dark";
  layout(g);
  g.save(); g.beginPath(); g.rect(X(0), Y(144), 144 * view.s, 144 * view.s); g.clip();
  box(g, 0, 0, 144, 144, dark ? "#1b1e27" : "#eceef1");
  const gold = dark ? "#8a7448" : "#c49a45", ink = dark ? "#0f1118" : "#475569";
  // LOADING ZONES: 23 by 11 in, against each alliance's wall.
  for (const [team, [x, y]] of Object.entries(LOADING)) {
    const side = team === "red" ? 1 : -1, wall = team === "red" ? 0 : 144, c = team === "red" ? (dark ? "#7f1d2b" : "#e11d48") : (dark ? "#23286f" : "#3b5bfd");
    for (const dy of [-10.9, 10.9]) box(g, Math.min(wall, wall + side * 11), y + dy - 0.6, Math.max(wall, wall + side * 11), y + dy + 0.6, c);
    box(g, x + side * 5 - 0.6, y - 11.5, x + side * 5 + 0.6, y + 11.5, c);
    // GARDENS: a strip in the corner, with POLLEN to start.
    const row = team === "red" ? 1.4 : 142.6, from = team === "red" ? 0 : 144;
    box(g, Math.min(from, from + side * 23), row - 1.4, Math.max(from, from + side * 23), row + 1.4, c);
    for (let i = 0; i < 4; i++) honeycomb(g, from + side * (1.6 + 2.9 * i), row, 1.25, gold);
  }
  g.strokeStyle = dark ? "#59606d" : "#b6bcc6"; g.lineWidth = 1;
  for (let i = 1; i < 6; i++) { line(g, [[24 * i, 0], [24 * i, 144]]); g.stroke(); line(g, [[0, 24 * i], [144, 24 * i]]); g.stroke(); }
  // FLOWERS
  for (const [x, y] of KEEP_OUTS.slice(2)) {
    g.fillStyle = gold; g.beginPath();
    for (let k = 0; k < 6; k++) g.lineTo(X(x) + 3.6 * view.s * Math.cos(k * Math.PI / 3), Y(y) + 3.6 * view.s * Math.sin(k * Math.PI / 3));
    g.fill();
    g.fillStyle = ink; g.beginPath(); g.arc(X(x), Y(y), 2.3 * view.s, 0, 7); g.fill();
    honeycomb(g, x, y, 1.4, gold);
  }
  g.restore();
  g.strokeStyle = dark ? "#59606d" : "#94a3b8"; g.lineWidth = 1; g.strokeRect(X(0) + 0.5, Y(144) + 0.5, 144 * view.s - 1, 144 * view.s - 1);
  g.fillStyle = css("--mute"); g.font = "12px Roboto, sans-serif"; g.textAlign = "center"; g.fillText("Audience", X(72), Y(0) + 14);
}

/* The HIVES from above, lowest parts first, tilted the way they're set. */
function drawHives(g) {
  if (!geom) return;
  const dark = prefs.theme === "dark", steel = dark ? "#5b6472" : "#94a3b8";
  for (const x of [49.5, 94.5]) { box(g, x - 1.2, 72 - 19.5, x + 1.2, 72 + 19.5, steel); }
  const bars = [...geom.bars].sort((a, b) => a[5] - b[5]);
  const cells = [...geom.cells].sort((a, b) => a.raised - b.raised);
  const cell = q => {
    const all = [...q.inner, ...q.outer].map(p => [p[0], p[1]]), hull = around(all), c = TEAM[q.hive];
    line(g, hull, true); g.fillStyle = dark ? "rgb(15 23 42 / .72)" : "rgb(255 255 255 / .72)"; g.fill();
    g.strokeStyle = c; g.globalAlpha = q.target ? 1 : 0.55; g.lineWidth = q.target ? 2 : 1.25; g.lineJoin = "round"; g.stroke();
    line(g, q.outer, true); if (q.target) { g.fillStyle = c; g.globalAlpha = 0.35; g.fill(); g.globalAlpha = 1; } g.stroke();
    g.globalAlpha = 1;
  };
  cells.filter(q => !q.raised).forEach(cell);
  g.lineCap = "round"; g.strokeStyle = steel; g.lineWidth = 1.5 * view.s;
  for (const b of bars) { line(g, [[b[0], b[1]], [b[3], b[4]]]); g.stroke(); }
  g.lineCap = "butt";
  cells.filter(q => q.raised).forEach(cell);
}
/* The outline around some points. */
function around(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => { const out = []; for (const q of list) { while (out.length > 1 && turn(out.at(-2), out.at(-1), q) <= 0) out.pop(); out.push(q); } out.pop(); return out; };
  return [...half(p), ...half(p.reverse())];
}

/* ---------- the map ---------- */
const logit = p => { const q = Math.min(Math.max(p, 1e-4), 1 - 1e-5); return Math.log(q / (1 - q)); };
const EDGE = [0.2, 0.7, 0.997].map(logit);
const image = document.createElement("canvas");
let scale = null;
/* Colors every pixel from the spots around it, so the edges between levels are clean lines. */
function drawHeat(rough) {
  if (!maps || !over.clientWidth) return;
  const g = fit($("heat"));
  const S = 144 * view.s, M = Math.min(Math.round(S * (rough ? 0.5 : g.dpr)), 900);
  if (M < 20) return;
  image.width = image.height = M;
  const ig = image.getContext("2d"), out = ig.createImageData(M, M), D = out.data;
  const kind = before ? "change" : layer.kind, chance = chanceGrid(maps, layer.after), { xs, n } = chance, L = chance.v.map(p => (p === p ? logit(p) : NaN));
  const was = before;
  let vals = null, colors = null;
  scale = null;
  if (kind === "steps") {
    vals = valueGrid(maps, layer).v;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < vals.length; i++) if (chance.v[i] >= 0.2 && vals[i] === vals[i]) { lo = Math.min(lo, vals[i]); hi = Math.max(hi, vals[i]); }
    if (layer.fast) hi = Math.min(hi, lo * 5);        // the slow tail would hide the difference between good spots
    const step = layer.steps.find(s => (hi - lo) / s <= 7) || layer.steps.at(-1), from = Math.floor(lo / step + 1e-6) * step, count = Math.max(1, Math.ceil((hi - from) / step - 1e-6));
    if (hi >= lo) scale = { from, step, count };
    colors = Array.from({ length: count }, (_, i) => { const f = count > 1 ? i / (count - 1) : 0.5; return rampColor(layer.fast ? 1 - f : f); });
  }
  const names = kind === "names" ? maps[state.vals.ball === "both" ? "pollen" : state.vals.ball].data : null, seen = new Set();
  const step = xs[1] - xs[0], band = new Int16Array(M), prev = new Int16Array(M);
  const col = Array.from({ length: M }, (_, k) => { const x = Math.min(Math.max(((k + 0.5) / M * 144 - xs[0]) / step, 0), n - 1.0001), i = Math.floor(x); return [i, x - i]; });
  const a0 = prefs.theme === "dark" ? 128 : 150, hatch = Math.max(5, Math.round(M / 110));
  const mix = (v, i, j, u, w) => {
    const a = v[j * n + i], b = v[j * n + i + 1], c = v[j * n + n + i], d = v[j * n + n + i + 1];
    const z = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + d * u * w;
    if (z === z) return z;
    let sum = 0, all = 0;
    if (a === a) { sum += a * (1 - u) * (1 - w); all += (1 - u) * (1 - w); } if (b === b) { sum += b * u * (1 - w); all += u * (1 - w); }
    if (c === c) { sum += c * (1 - u) * w; all += (1 - u) * w; } if (d === d) { sum += d * u * w; all += u * w; }
    return all > 1e-6 ? sum / all : NaN;
  };
  for (let py = 0; py < M; py++) {
    const [j, w] = col[M - 1 - py];
    prev.set(band);
    for (let px = 0; px < M; px++) {
      const [i, u] = col[px], z = mix(L, i, j, u, w), o = 4 * (py * M + px);
      let b = z >= EDGE[2] ? 3 : z >= EDGE[1] ? 2 : z >= EDGE[0] ? 1 : 0, c = null, a = a0;
      if (kind === "chance") { if (b) { c = levelColor(b); if (b === 1 && (px + py) % (2 * hatch) >= hatch) a = a0 * 0.55; } }
      else if (kind === "change") {
        const p = 1 / (1 + Math.exp(-z)), now = z === z ? p : 0, then = between(was, (px + 0.5) / M * 144, 144 - (py + 0.5) / M * 144) || 0, d = now - then;
        b = Math.abs(d) < 0.02 || Math.max(now, then) < 0.2 ? 0 : Math.sign(d) * (Math.abs(d) < 0.1 ? 1 : Math.abs(d) < 0.3 ? 2 : 3);
        if (b) { c = b > 0 ? BETTER : WORSE; a = [0, 60, 120, 190][Math.abs(b)]; }
      } else if (b && kind === "steps") { const v = mix(vals, i, j, u, w); b = v === v ? 1 + Math.min(Math.max(Math.floor((v - scale.from) / scale.step), 0), scale.count - 1) : 0; if (b) c = colors[b - 1]; }
      else if (b) { const e = names[((w > 0.5 ? j + 1 : j) * n + (u > 0.5 ? i + 1 : i)) * PER + AT.error]; b = e >= 0 ? e + 1 : 0; if (b) { seen.add(e); c = NAME_COLORS[ERRORS[e]]; } }
      band[px] = b;
      if (!c) continue;
      // A stronger line where one color meets the next.
      if ((px && band[px - 1] !== b && band[px - 1]) || (py && prev[px] !== b && prev[px])) a = Math.min(255, a + 70);
      D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = a;
    }
  }
  ig.putImageData(out, 0, 0);
  const size = maps[Object.keys(maps)[0]].P.robotSize, R = size / 2;
  const px = v => Math.round(v * g.dpr) / g.dpr, a = px(X(R)), b = px(Y(144 - R));     // whole pixels, or the edge smears
  g.save(); g.beginPath(); g.rect(a, b, px(X(144 - R)) - a, px(Y(R)) - b); g.clip();
  g.imageSmoothingEnabled = M < S * g.dpr; g.drawImage(image, X(0), Y(144), S, S);
  for (const [x0, y0, x1, y1] of keepOutBoxes(size)) g.clearRect(X(x0), Y(y1), (x1 - x0) * view.s, (y1 - y0) * view.s);
  g.restore();
  drawLegend(kind, [...seen]);
}
function drawLegend(kind, seen) {
  const key = (c, text, more = "") => h("span", { class: "key" }, h("i", { style: `background:${rgb(c, prefs.theme === "dark" ? 0.75 : 0.8)}${more}` }), text);
  let kids = [];
  if (kind === "chance") kids = LEVEL_KEYS.map(([l, text]) => key(levelColor(l), text));
  else if (kind === "change") kids = [key(BETTER, "Better than before"), key(WORSE, "Worse than before")];
  else if (kind === "names") kids = seen.sort((a, b) => a - b).map(e => key(NAME_COLORS[ERRORS[e]], ERROR_NAMES[ERRORS[e]]));
  else if (scale) {
    const { from, step, count } = scale, d = step < 0.1 ? 2 : step < 1 ? 1 : 0;
    kids = [h("span", { class: "ramp num" }, Array.from({ length: count }, (_, i) => { const f = count > 1 ? i / (count - 1) : 0.5; return h("span", { style: `border-color:${rgb(rampColor(layer.fast ? 1 - f : f))}` }, (from + i * step).toFixed(d) + (i ? "" : layer.unit)); }))];
  }
  $("legend").replaceChildren(...(kids.length ? kids : [h("span", {}, "No shot reaches 20% from anywhere. Try a higher top speed or more hood angle.")]));
}

/* ---------- the robot and its shots ---------- */
let queued = false;
export function drawOver() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paintOver(); }); } }
function paintOver() {
  if (!over.clientWidth) return;
  const g = fit(over), dark = prefs.theme === "dark", ink = dark ? "#f8fafc" : "#0f172a", { x, y } = state.spot;
  const size = valueOf(FIELDS.robotSize, state.vals), half = size / 2 * view.s;
  drawHives(g);
  for (const e of extras) e(g, X, Y, view.s);
  if (spot?.twenty) {
    g.lineWidth = 1;
    for (const t of spot.twenty) { g.strokeStyle = t.end === "in" ? rgb(dark ? [248, 250, 252] : [15, 23, 42], 0.22) : rgb([248, 113, 113], 0.75); flat(g, t.path); }
  }
  if (spot?.path) { g.strokeStyle = ink; g.lineWidth = 2; if (spot.end !== "in") g.setLineDash([5, 4]); flat(g, spot.path); g.setLineDash([]); }
  const a = -(spot?.heading ?? 90) * Math.PI / 180;
  g.save(); g.translate(X(x), Y(y)); g.rotate(a);
  g.beginPath(); g.roundRect(-half, -half, 2 * half, 2 * half, 4);
  g.fillStyle = dark ? "rgb(59 130 246 / .35)" : "rgb(37 99 235 / .25)"; g.fill(); g.strokeStyle = "#3b82f6"; g.lineWidth = 2; g.stroke();
  g.beginPath(); g.moveTo(half - 3, 0); g.lineTo(half - 10, -5); g.lineTo(half - 10, 5); g.closePath(); g.fillStyle = "#3b82f6"; g.fill();
  g.beginPath(); g.arc(valueOf(FIELDS.exitFwd, state.vals) * view.s, -valueOf(FIELDS.exitLat, state.vals) * view.s, 3, 0, 7); g.fillStyle = ink; g.fill();
  g.restore();
  if (ball) { g.beginPath(); g.arc(X(ball.x), Y(ball.y), Math.max(4, ball.r * view.s), 0, 7); g.fillStyle = "#f59e0b"; g.fill(); }
}
function flat(g, p) { g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); for (let i = 3; i < p.length; i += 3) g.lineTo(X(p[i]), Y(p[i + 1])); g.stroke(); }

/* ---------- moving the robot ---------- */
export const moveRobot = (x, y) => change(s => { s.spot = { x, y }; }, "spot");

const at = e => { const b = over.getBoundingClientRect(); return [(e.clientX - b.left - view.x) / view.s, 144 - (e.clientY - b.top - view.y) / view.s]; };
const tidy = v => (prefs.cm ? Math.round(v * 2.54) / 2.54 : Math.round(v * 2) / 2);
let grab = null, tap = null;
const onRobot = (x, y) => Math.max(Math.abs(x - state.spot.x), Math.abs(y - state.spot.y)) < valueOf(FIELDS.robotSize, state.vals) / 2 + 1;
/* On a touch screen, a finger on the robot drags it, a tap moves it, and anything else scrolls the page. */
over.addEventListener("touchstart", e => { if (e.touches.length === 1 && onRobot(...at(e.touches[0]))) e.preventDefault(); }, { passive: false });
over.addEventListener("pointerdown", e => {
  if (e.button) return;
  const [x, y] = at(e);
  if (x < -4 || x > 148 || y < -4 || y > 148) return;
  if (e.pointerType === "touch" && !onRobot(x, y)) { tap = [e.clientX, e.clientY, x, y]; return; }
  over.setPointerCapture(e.pointerId); over.focus({ focusVisible: false }); e.preventDefault();
  grab = onRobot(x, y) ? [state.spot.x - x, state.spot.y - y] : [0, 0];
  over.classList.add("dragging"); $("hover").hidden = true;
  if (!onRobot(x, y)) moveRobot(tidy(x), tidy(y));
});
over.addEventListener("pointermove", e => {
  const [x, y] = at(e);
  if (grab) { moveRobot(tidy(x + grab[0]), tidy(y + grab[1])); return; }
  over.classList.toggle("on-robot", onRobot(x, y));
  if (e.pointerType === "mouse") showHover(x, y);
});
const drop = () => { if (grab) { grab = null; endRun(); over.classList.remove("dragging"); } };
over.addEventListener("pointerup", e => {
  if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 10) { moveRobot(tidy(tap[2]), tidy(tap[3])); endRun(); }
  tap = null; drop();
});
over.addEventListener("pointercancel", () => { tap = null; drop(); });
over.addEventListener("pointerleave", () => { $("hover").hidden = true; });
over.addEventListener("keydown", e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (!d) return;
  e.preventDefault();
  const k = (e.shiftKey ? 6 : 1) / (prefs.cm ? 2.54 : 1);
  stepRobot(d[0] * k, d[1] * k);
});
/* Steps over a keep-out instead of getting stuck against it. */
function stepRobot(dx, dy) {
  const { x, y } = state.spot;
  for (let k = 1; k < 80; k++) {
    const p = fits(x + k * dx, y + k * dy), along = (p.x - x) * dx + (p.y - y) * dy, side = Math.abs((p.x - x) * dy - (p.y - y) * dx);
    if (along > 0.4 * (dx * dx + dy * dy) && side < 1e-6) { moveRobot(p.x, p.y); return; }
  }
}
/* A place on the field, from the corner or the center, whichever is picked. */
export const sayPlace = (x, y) => (prefs.center ? `${inches(x - 72, prefs.cm)}, ${inches(y - 72, prefs.cm)}` : `${inches(x, prefs.cm)}, ${inches(y, prefs.cm)}`).replace(/ (in|cm),/, ",");

function showHover(x, y) {
  const tip = $("hover");
  if (!maps || x < 0 || x > 144 || y < 0 || y > 144) { tip.hidden = true; return; }
  const p = fits(x, y), can = Math.hypot(p.x - x, p.y - y) < 0.01, lines = [];
  if (!can) lines.push("The robot doesn't fit here");
  else {
    const c = between(chanceGrid(maps, layer.after), x, y), m = maps[state.vals.ball === "both" ? "pollen" : state.vals.ball];
    const near = v => Math.min(Math.max(Math.round((v - m.xs[0]) / (m.xs[1] - m.xs[0])), 0), m.n - 1), o = (near(y) * m.n + near(x)) * PER, l = levelOf(c);
    lines.push(h("b", { class: "l" + l }, `${sayChance(c || 0)} go in`));
    if (l) lines.push(`Hood ${m.data[o + AT.hood].toFixed(0)}° · ${Math.round(m.data[o + AT.rpm] / 10) * 10} rpm`);
    else lines.push(shortWhy(WHYS[m.data[o + AT.why]]) || LEVEL_NAMES[0]);
    if (layer === LAYERS.pace && l) lines.push(`${Math.round(between(valueGrid(maps, layer), x, y))} s per TIP`);
  }
  lines.push(sayPlace(x, y));
  tip.replaceChildren(...lines.map((t, i) => h("div", { class: i === lines.length - 1 ? "mute num" : "num" }, t)));
  tip.hidden = false;
  const W = over.clientWidth, w = tip.offsetWidth, t = tip.offsetHeight, px = X(x), py = Y(y);
  tip.style.left = (px + 14 + w > W ? px - w - 14 : px + 14) + "px";
  tip.style.top = Math.min(Math.max(py - t - 10, 0), over.clientHeight - t) + "px";
}

/* ---------- what the rest of the page calls ---------- */
export const showGeometry = x => { geom = x; drawOver(); };
export const showMaps = (x, rough) => { maps = x; drawHeat(rough); };
export const showLayer = id => { layer = LAYERS[id] || LAYERS.chance; drawHeat(); };
export const showSpot = d => { spot = d; drawOver(); };
export const showBall = b => { ball = b; drawOver(); };
export const showExtras = list => { extras = list; drawOver(); };
export const comparing = () => !!before;
export const compare = on => { before = on && maps ? chanceGrid(maps, layer.after) : null; drawHeat(); };
export const redraw = () => { if (over.clientWidth) { drawGround(); drawHeat(); paintOver(); } };
export const currentMaps = () => maps;
new ResizeObserver(redraw).observe($("stage"));
