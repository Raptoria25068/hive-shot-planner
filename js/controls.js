/* The page's controls: buttons, menus, number boxes, choices and help. */
import { BASICS, FIELDS, GROUPS, nudge, read, show, unitOf } from "./settings.js";
import { endRun, prefs, set, startRun, state } from "./store.js";

/* Builds an element. on* props are listeners, null props are left out. */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
export const $ = id => document.getElementById(id);

/* Material icons (Apache 2.0), the set RaptDash uses. */
const PATHS = {
  plan: "M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0013 3.06V1h-2v2.06A8.994 8.994 0 003.06 11H1v2h2.06A8.994 8.994 0 0011 20.94V23h2v-2.06A8.994 8.994 0 0020.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z",
  whatif: "M3.5 18.49l6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99z",
  match: "M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61l1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42A8.962 8.962 0 0012 4c-4.97 0-9 4.03-9 9s4.02 9 9 9a8.994 8.994 0 007.03-14.61zM12 20c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z",
  shots: "M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 10H3V8h2v4h2V8h2v4h2V8h2v4h2V8h2v4h2V8h2v8z",
  undo: "M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z",
  redo: "M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16a8.002 8.002 0 017.6-5.5c1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z",
  sun: "M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2a1 1 0 000-2H2a1 1 0 000 2zm18 0h2a1 1 0 000-2h-2a1 1 0 000 2zM11 2v2a1 1 0 002 0V2a1 1 0 00-2 0zm0 18v2a1 1 0 002 0v-2a1 1 0 00-2 0zM5.99 4.58a1 1 0 00-1.41 1.41l1.06 1.06a1 1 0 001.41-1.41L5.99 4.58zm12.37 12.37a1 1 0 00-1.41 1.41l1.06 1.06a1 1 0 001.41-1.41l-1.06-1.06zm1.06-10.96a1 1 0 00-1.41-1.41l-1.06 1.06a1 1 0 001.41 1.41l1.06-1.06zM7.05 18.36a1 1 0 00-1.41-1.41l-1.06 1.06a1 1 0 001.41 1.41l1.06-1.06z",
  moon: "M12 3a9 9 0 109 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 01-4.4 2.26 5.403 5.403 0 01-3.14-9.8c-.44-.06-.9-.1-1.36-.1z",
  keys: "M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z",
  gear: "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.61 3.61 0 018.4 12c0-1.98 1.62-3.6 3.6-3.6s3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
  down: "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z",
  presets: "M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15l-5-2.18L7 18V5h10v13z",
  share: "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z",
  export: "M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z",
  close: "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
};
export function icon(name, size = 20) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size); s.setAttribute("height", size); s.setAttribute("aria-hidden", "true");
  p.setAttribute("d", PATHS[name]); s.append(p);
  return s;
}

/* ---------- floating panels ---------- */
let open = null;
export function closeFloat(focus = false) {
  if (!open) return;
  const { el, by, done } = open;
  open = null; el.remove(); by.setAttribute("aria-expanded", "false"); done?.();
  if (focus) by.focus();
}
/* Opens content next to a button, or closes it when it's already open. */
export function float(by, kind, content, done) {
  if (open?.by === by) { closeFloat(true); return null; }
  closeFloat();
  const el = h("div", { class: "float " + kind, role: kind === "menu" ? "menu" : "dialog" }, content);
  (by.closest("dialog") || document.body).append(el);
  open = { el, by, done, top: by.getBoundingClientRect().top };
  by.setAttribute("aria-expanded", "true");
  place();
  return el;
}
function place() {
  const { el, by } = open, b = by.getBoundingClientRect(), w = el.offsetWidth, t = el.offsetHeight, room = 8;
  const x = Math.min(Math.max(b.left, room), innerWidth - w - room);
  const below = b.bottom + 4 + t <= innerHeight - room || b.top < innerHeight - b.bottom;
  el.style.left = x + "px";
  el.style.top = Math.max(room, below ? Math.min(b.bottom + 4, innerHeight - t - room) : b.top - t - 4) + "px";
}
document.addEventListener("pointerdown", e => { if (open && !open.el.contains(e.target) && !open.by.contains(e.target)) closeFloat(); }, true);
document.addEventListener("keydown", e => {
  if (!open) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeFloat(true); return; }
  if (!open.el.classList.contains("menu") || !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) || e.target.tagName === "INPUT") return;
  e.preventDefault();
  const items = [...open.el.querySelectorAll("button[role^=menuitem]")], i = items.indexOf(document.activeElement);
  items[e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (i + (e.key === "ArrowDown" ? 1 : items.length - (i < 0 ? 0 : 1))) % items.length]?.focus();
}, true);
addEventListener("resize", () => closeFloat());
document.addEventListener("scroll", () => { if (open && Math.abs(open.by.getBoundingClientRect().top - open.top) > 2) closeFloat(); }, true);

/* items: { label, on, run, x } or { head } or an element. */
function menu(by, items) {
  const rows = (typeof items === "function" ? items() : items).filter(Boolean).map(i => {
    if (i instanceof Node) return i;
    if (i.head) return h("div", { class: "label" }, i.head);
    return h("button", { type: "button", role: i.on === undefined ? "menuitem" : "menuitemradio", "aria-checked": i.on === undefined ? null : String(!!i.on), onclick: () => { closeFloat(true); i.run(); } }, i.label);
  });
  const el = float(by, "menu", rows);
  if (el && by.matches(":focus-visible")) (el.querySelector("[aria-checked=true]") || el.querySelector("button"))?.focus();
}
export const help = text => h("button", { type: "button", class: "help", "aria-label": "Explain", "aria-expanded": "false", onclick: e => float(e.currentTarget, "tip", text) }, "?");

/* ---------- buttons ---------- */
/* A button that explains itself on hover when it can't act. */
export function canAct(el, why) {
  if (why) { el.setAttribute("aria-disabled", "true"); el.title = why; } else { el.removeAttribute("aria-disabled"); el.title = el.dataset.title || ""; }
}
export function button(label, run, { cls = "", title = "", ...more } = {}) {
  const el = h("button", { type: "button", class: "btn " + cls, title, "data-title": title, ...more, onclick: e => { if (el.getAttribute("aria-disabled") !== "true") run(e); } }, label);
  return el;
}
export function iconButton(name, title, run) {
  const el = h("button", { type: "button", class: "icon", title, "data-title": title, "aria-label": title, onclick: e => { if (el.getAttribute("aria-disabled") !== "true") run(e); } }, icon(name));
  return el;
}
export const dropdown = (label, items, more) => { const el = button([label, icon("down", 16)], () => menu(el, items), { "aria-haspopup": "menu", "aria-expanded": "false", ...more }); return el; };

/* One of a few: arrow keys move, like radio buttons. */
export function segmented(name, options, now, pickIt) {
  const el = h("div", { class: "seg", role: "radiogroup", "aria-label": name });
  const paint = v => [...el.children].forEach((b, i) => { const on = options[i][0] === v; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; });
  for (const [v, label] of options) el.append(h("button", { type: "button", role: "radio", onclick: () => { if (!el.dataset.off) pickIt(v); } }, label));
  el.addEventListener("keydown", e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d || el.dataset.off) return;
    e.preventDefault(); e.stopPropagation();
    const i = ([...el.children].indexOf(document.activeElement) + d + options.length) % options.length;
    el.children[i].focus(); pickIt(options[i][0]);
  });
  paint(now); el.paint = paint;
  return el;
}

/* ---------- number boxes ---------- */
let lastScroll = 0;
addEventListener("wheel", e => { if (!e.target.closest?.(".box")) lastScroll = Date.now(); }, { capture: true, passive: true });
/* A box for a number. f gives its limits, step and unit; get and put read and write it. Scroll over it
   or press up and down to step it. */
export function numberBox(f, get, put, { name = f.label, wide = false } = {}) {
  const input = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", spellcheck: "false", "aria-label": name });
  const unit = h("span"), box = h("div", { class: "box" + (wide ? " wide" : "") }, input, unit);
  const blankOk = !!f.auto || f.empty, now = () => { const v = get(); return v ?? (f.auto ? f.auto(state.vals) : f.def ?? f.lo); };
  const paint = () => {
    const v = get();
    if (document.activeElement !== input || !input.dataset.typing) input.value = v === null ? "" : show(f, v, prefs.cm);
    input.placeholder = v === null && f.auto ? show(f, now(), prefs.cm) : f.ghost || "";
    unit.textContent = unitOf(f, prefs.cm);
    if (!input.dataset.typing) box.classList.remove("bad");
  };
  const say = v => { box.title = `${show(f, f.lo, prefs.cm)} to ${show(f, f.hi, prefs.cm)}${f.unit ? " " + unitOf(f, prefs.cm).replace("± ", "") : ""}`; return v; };
  input.addEventListener("input", () => {
    if (!input.dataset.typing) startRun();
    input.dataset.typing = "1";
    const t = input.value.trim();
    if (t === "" && blankOk) { box.classList.remove("bad"); put(null); return; }
    const v = t === "" ? NaN : read(f, t, prefs.cm), ok = Number.isFinite(v) && v >= f.lo - 1e-9 && v <= f.hi + 1e-9;
    box.classList.toggle("bad", !ok);
    if (ok) put(v);
  });
  const settle = () => {
    if (!input.dataset.typing) return;
    const v = input.value.trim() === "" ? NaN : read(f, input.value, prefs.cm);
    if (Number.isFinite(v)) put(Math.min(Math.max(v, f.lo), f.hi));       // past a limit: the limit
    delete input.dataset.typing; endRun(); paint();
  };
  const step = by => { settle(); put(nudge(f, now(), by, prefs.cm)); input.value = show(f, now(), prefs.cm); };
  input.addEventListener("blur", settle);
  input.addEventListener("focus", () => { say(); requestAnimationFrame(() => { if (document.activeElement === input) input.select(); }); });
  input.addEventListener("keydown", e => {
    if (e.key === "Enter") { settle(); input.select(); }
    if (e.key === "Escape" && input.dataset.typing) { delete input.dataset.typing; endRun(); paint(); input.blur(); }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); if (!box.dataset.off) step((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 5 : 1)); }
  });
  let turned = 0;
  box.addEventListener("wheel", e => {
    // Scrolling past a box on the way down the page leaves it alone.
    if (box.dataset.off || e.ctrlKey || Date.now() - lastScroll < 350) { lastScroll = Date.now(); return; }
    e.preventDefault();
    turned += e.deltaMode ? e.deltaY * 30 : e.deltaY;
    if (Math.abs(turned) >= 30) { step(turned < 0 ? 1 : -1); turned = 0; }
  }, { passive: false });
  box.addEventListener("pointerdown", e => { if (e.target !== input) { e.preventDefault(); input.focus(); } });
  box.paint = paint; box.input = input;
  say(); paint();
  return box;
}

/* ---------- a setting's row ---------- */
const painters = new Set();
/* Every row on the page follows the settings. */
export function paintRows() { for (const p of painters) p.el.isConnected || !p.seen ? (p.paint(), p.seen ||= p.el.isConnected) : painters.delete(p); }
export function row(f) {
  let ctl, trigger;
  if (f.kind === "number") ctl = numberBox(f, () => state.vals[f.k], x => set(f.k, x));
  else if (f.options.length > 3 || f.options.some(o => String(o[1]).length > 14)) {
    trigger = h("span");
    ctl = dropdown(trigger, () => f.options.map(([v, label]) => ({ label, on: state.vals[f.k] === v, run: () => set(f.k, v) })), { cls: "pickbtn", "aria-label": f.label });
  } else ctl = segmented(f.label, f.options, state.vals[f.k], v => set(f.k, v));
  const el = h("div", { class: "row", "data-k": f.k }, h("span", { class: "name" }, f.label), f.help ? help(f.help) : null, h("div", { class: "ctl" }, ctl));
  const paint = () => {
    el.hidden = !!f.when && !f.when(state.vals);
    const why = f.needs?.(state.vals) || "";
    el.toggleAttribute("data-off", !!why); el.title = why;
    if (f.kind === "number") { ctl.input.disabled = !!why; if (why) ctl.dataset.off = "1"; else delete ctl.dataset.off; ctl.paint(); }
    else if (trigger) { trigger.textContent = f.options.find(o => o[0] === state.vals[f.k])[1]; canAct(ctl, why); }
    else { ctl.paint(state.vals[f.k]); if (why) ctl.dataset.off = "1"; else delete ctl.dataset.off; }
  };
  painters.add({ el, paint });
  paint();
  return el;
}
/* A group of settings that folds away. count says how many differ from the defaults. */
export function fold(id, title, fill, count) {
  const body = h("div"), n = h("span", { class: "count" }), isOpen = () => prefs.open.includes(id);
  const top = h("button", { type: "button", "aria-expanded": String(isOpen()), onclick: () => { prefs.open = isOpen() ? prefs.open.filter(x => x !== id) : [...prefs.open, id]; draw(); toggled(); } }, title, n, icon("down", 18));
  const draw = () => { top.setAttribute("aria-expanded", String(isOpen())); body.hidden = !isOpen(); if (isOpen() && !body.childElementCount) body.append(...[fill()].flat().filter(Boolean)); };
  const el = h("div", { class: "fold" }, top, body);
  el.show = () => { if (!isOpen()) { prefs.open.push(id); draw(); toggled(); } };
  if (count) painters.add({ el, paint: () => { const c = count(); n.textContent = c ? `${c} changed` : ""; } });
  draw(); if (count) n.textContent = count() ? `${count()} changed` : "";
  return el;
}
let toggled = () => {};
export const onFold = fn => { toggled = fn; };

/* ---------- small things ---------- */
let toastT = 0;
export function toast(text) {
  const t = $("toast");
  t.textContent = text; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200);
}
/* A canvas sized to its box on this screen. Returns its context, in CSS pixels, with w and h. */
export function fit(canvas) {
  const w = canvas.clientWidth, t = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2.5), W = Math.round(w * dpr), H = Math.round(t * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, t);
  return Object.assign(g, { w, h: t, dpr });
}
export const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export { BASICS, FIELDS, GROUPS };
