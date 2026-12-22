/* A plain line-and-band chart, with a crosshair. */
import { css, fit, h } from "./controls.js";
import { levelColor } from "./layers.js";
import { prefs } from "./store.js";

const rgb = (c, a) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;
function ticks(lo, hi, about) {
  const raw = (hi - lo) / about, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(k => k * p >= raw) * p, out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}
/* draw(plot) paints with plot.X and plot.Y. x and y are [lo, hi]. pick(x) and over(x or null) report the pointer. */
export function chart({ label, x, y, say = String, sayY = String, low = false, draw, pick, over }) {
  const canvas = h("canvas", { role: "img", "aria-label": label }), el = h("div", { class: "chart" + (low ? " low" : "") }, canvas);
  let at = null, box = null;
  const paint = () => {
    if (!canvas.clientWidth) return;
    const g = fit(canvas), L = 44, R = 12, T = 8, B = 24;
    box = { L, w: g.w - L - R };
    const X = v => L + (v - x[0]) / (x[1] - x[0]) * box.w, Y = v => g.h - B - (v - y[0]) / (y[1] - y[0]) * (g.h - T - B);
    g.font = "11px Roboto, sans-serif"; g.lineWidth = 1;
    for (const v of ticks(...y, low ? 3 : 5)) { g.strokeStyle = css("--line"); g.beginPath(); g.moveTo(L, Math.round(Y(v)) + 0.5); g.lineTo(g.w - R, Math.round(Y(v)) + 0.5); g.stroke(); g.fillStyle = css("--mute"); g.textAlign = "right"; g.fillText(sayY(v), L - 6, Y(v) + 4); }
    g.textAlign = "center"; g.fillStyle = css("--mute");
    for (const v of ticks(...x, Math.max(3, Math.min(8, Math.floor(box.w / 70))))) g.fillText(say(v), X(v), g.h - 7);
    draw({ g, X, Y, ink: css("--text"), mute: css("--mute"), dark: prefs.theme === "dark" });
    if (at !== null) { g.strokeStyle = css("--mute"); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(at), T); g.lineTo(X(at), g.h - B); g.stroke(); g.setLineDash([]); }
  };
  const value = e => { const b = canvas.getBoundingClientRect(); return Math.min(Math.max(x[0] + (e.clientX - b.left - box.L) / box.w * (x[1] - x[0]), x[0]), x[1]); };
  if (over) {
    canvas.addEventListener("pointermove", e => { at = value(e); over(at); paint(); });
    canvas.addEventListener("pointerleave", () => { at = null; over(null); paint(); });
  }
  if (pick) canvas.addEventListener("click", e => pick(value(e)));
  else canvas.style.cursor = "default";
  new ResizeObserver(paint).observe(canvas);
  el.paint = paint;
  return el;
}
/* Bands stacked from the bottom: rows of [x, guaranteed, likely, possible] shares. */
export function bands({ g, X, Y }, rows) {
  if (rows.length < 2) return;
  let base = rows.map(() => 0);
  for (const l of [3, 2, 1]) {
    const top = rows.map((r, i) => base[i] + r[4 - l]);
    g.beginPath(); rows.forEach((r, i) => g.lineTo(X(r[0]), Y(top[i]))); [...rows.keys()].reverse().forEach(i => g.lineTo(X(rows[i][0]), Y(base[i]))); g.closePath();
    g.fillStyle = rgb(levelColor(l), 0.45); g.fill();
    g.beginPath(); rows.forEach((r, i) => g.lineTo(X(r[0]), Y(top[i]))); g.strokeStyle = rgb(levelColor(l), 1); g.lineWidth = 1.5; g.stroke();
    base = top;
  }
}
