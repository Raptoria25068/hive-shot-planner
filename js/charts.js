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
/* The finest step a chart picks: about one pixel, on a round number, from a tenth of the setting's step up to all of it. */
export function fineStep(span, step) {
  const px = span / 800, least = Math.max(step / 10, 0.01);
  for (let p = 0.01; p <= step; p *= 10) for (const k of [1, 2, 5]) if (k * p >= Math.max(px, least) - 1e-9 && k * p <= step) return k * p;
  return step;
}
/* draw(plot) paints with plot.X and plot.Y. x and y are [lo, hi]. snap(x) rounds the pointer's value.
   over(x or null) follows the pointer and the arrow keys, pick(x) takes a click, a tap or Enter, and now() is the value in use. */
export function chart({ label, x, y, say = String, sayY = String, low = false, draw, pick, over, snap = v => v, step = 0, now }) {
  const canvas = h("canvas", pick ? { role: "slider", tabindex: "0", "aria-label": label, "aria-valuemin": x[0], "aria-valuemax": x[1] } : { role: "img", "aria-label": label }), el = h("div", { class: "chart" + (low ? " low" : "") }, canvas);
  let at = null, box = null;
  const tell = () => { if (pick) { const v = at ?? now(); canvas.setAttribute("aria-valuenow", v); canvas.setAttribute("aria-valuetext", say(v)); } };
  const paint = () => {
    if (!canvas.clientWidth) return;
    const g = fit(canvas), L = 44, R = 12, T = 8, B = 24;
    box = { L, w: g.w - L - R };
    const X = v => L + (v - x[0]) / (x[1] - x[0]) * box.w, Y = v => g.h - B - (v - y[0]) / (y[1] - y[0]) * (g.h - T - B);
    g.font = "11px Roboto, sans-serif"; g.lineWidth = 1;
    for (const v of ticks(...y, low ? 3 : 5)) { g.strokeStyle = css("--line"); g.beginPath(); g.moveTo(L, Math.round(Y(v)) + 0.5); g.lineTo(g.w - R, Math.round(Y(v)) + 0.5); g.stroke(); g.fillStyle = css("--mute"); g.textAlign = "right"; g.fillText(sayY(v), L - 6, Y(v) + 4); }
    // A label under a value, kept inside the chart. The pointer's own label goes over the ones it would cover.
    const label = v => { const t = say(v), w = g.measureText(t).width; return { t, w, mid: Math.min(Math.max(X(v), w / 2 + 2), g.w - w / 2 - 2) }; }, mine = at === null ? null : label(at);
    g.textAlign = "center"; g.fillStyle = css("--mute");
    for (const v of ticks(...x, Math.max(3, Math.min(8, Math.floor(box.w / 70))))) { const l = label(v); if (!mine || Math.abs(l.mid - mine.mid) > (l.w + mine.w) / 2 + 12) g.fillText(l.t, l.mid, g.h - 7); }
    if (at !== null) { g.strokeStyle = css("--mute"); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(at), T); g.lineTo(X(at), g.h - B); g.stroke(); g.setLineDash([]); }
    draw({ g, X, Y, at, ink: css("--text"), mute: css("--mute"), dark: prefs.theme === "dark" });
    if (mine) {
      const w = mine.w + 12, mid = Math.min(mine.mid, g.w - w / 2);
      g.fillStyle = css("--text"); g.beginPath(); g.roundRect(mid - w / 2, g.h - B + 4, w, 18, 4); g.fill();
      g.fillStyle = css("--bg"); g.textAlign = "center"; g.fillText(mine.t, mid, g.h - 7);
    }
    tell();
  };
  const value = e => { const b = canvas.getBoundingClientRect(); return Math.min(Math.max(snap(x[0] + (e.clientX - b.left - box.L) / box.w * (x[1] - x[0])), x[0]), x[1]); };
  const move = v => { if (v === at) return; at = v; over(v); };
  if (over) {
    canvas.addEventListener("pointermove", e => move(value(e)));
    for (const gone of ["pointerleave", "pointercancel", "blur"]) canvas.addEventListener(gone, () => move(null));
  }
  if (pick) {
    canvas.addEventListener("click", e => pick(value(e)));
    // A finger slides along the chart and picks where it lifts.
    canvas.addEventListener("pointerup", e => { if (e.pointerType !== "mouse" && at !== null) pick(at); });
    canvas.addEventListener("keydown", e => {
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key], v = at ?? now();
      if (by) move(Math.min(Math.max(snap(v + by * step * (e.shiftKey ? 10 : 1)), x[0]), x[1]));
      else if (e.key === "Home" || e.key === "End") move(x[e.key === "Home" ? 0 : 1]);
      else if (e.key === "Enter" || e.key === " ") pick(v);
      else if (e.key === "Escape" && at !== null) move(null);
      else return;
      e.preventDefault(); e.stopPropagation();
    });
  } else canvas.style.cursor = "default";
  new ResizeObserver(paint).observe(canvas);
  el.paint = paint;
  /* Shows another chart's pointer here. */
  el.show = v => { at = v; paint(); };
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
