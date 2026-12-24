/* The Shot part: how often it goes in, what to set, and what gets in the way. */
import { button, h, help, segmented } from "./controls.js";
import { ERROR_KEYS, ERROR_NAMES, LEVEL_NAMES, levelOf, sayChance } from "./layers.js";
import { drawSide } from "./side.js";
import { sayPlace } from "./field.js";
import { inches } from "./settings.js";
import { prefs, state } from "./store.js";
import { inTheWay, longWhy } from "./words.js";

let host = null, calls = {}, spots = null, which = "pollen", more = false, stale = 0;
export function initShot(el, on) { host = el; calls = on; }
/* The ball on show. With both, it's the one picked here, starting with the harder one. */
export const shownBall = () => (state.vals.ball === "both" ? which : state.vals.ball);
export const shownSpot = () => spots?.[shownBall()] ?? null;
export function pickHarder(all) { if (state.vals.ball === "both" && !picked) which = all.nectar.chance < all.pollen.chance ? "nectar" : "pollen"; }
let picked = false;
export const freshBall = () => { picked = false; };

const n = (v, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const either = (lo, hi, d, unit) => `−${n(lo, d)} to +${n(hi, d)}${unit}`;
const pairs = list => h("dl", { class: "pairs" }, list.filter(Boolean).flatMap(([a, b]) => [h("dt", {}, a), h("dd", {}, b)]));

/* Marks the numbers as old while new ones are on the way, but only if that takes long enough to see. */
export const fresh = () => clearTimeout(stale);
export function waiting() { fresh(); stale = setTimeout(() => host.querySelector(".body")?.classList.add("stale"), 400); }

export function showShot(all) {
  spots = all; fresh();
  const d = shownSpot(), v = state.vals;
  if (!d) return;
  const l = levelOf(d.chance), can = d.hood !== undefined && l > 0, body = [];
  if (v.ball === "both") body.push(h("div", { class: "bar" }, segmented("Ball shown", [["pollen", "POLLEN"], ["nectar", "NECTAR"]], which, b => { which = b; picked = true; calls.ball(); })));
  body.push(h("div", { class: "verdict" }, h("b", { class: "num l" + l }, sayChance(Math.max(d.chance, 0))), h("span", {}, "go in"), h("span", { class: "word l" + l }, LEVEL_NAMES[l])));
  // Both of these are always here and always the same height, so nothing below moves while the robot is dragged.
  const note = d.hit && d.hit.chance > 0.02 ? `${inTheWay(d.hit.what)} is close. It stops ${sayChance(d.hit.chance)} of shots.` : d.kept < 0.99 ? (v.spinDir === "top" ? "Some bounce back out." : "Some bounce back out. Try topspin.") : "";
  body.push(h("p", { class: "note" }, can ? note : ""));
  const dial = (name, value, unit) => h("div", {}, h("dt", {}, name), h("dd", {}, value, unit ? h("small", {}, unit) : null));
  body.push(can ? h("dl", { class: "dials" }, dial("Hood", `${n(d.hood, 1)}°`), dial("Flywheel", n(d.rpm), "rpm"), dial("Heading", `${n(d.heading, 1)}°`)) : h("p", { class: "dials why" }, longWhy(d.why, d.hit)));
  body.push(h("canvas", { id: "side", role: "img", "aria-label": `Side view of the shot${can ? `, ${n(d.apex)} inches high at the top` : ""}` }));
  body.push(h("div", { class: "bar" }, button("Replay", calls.replay, { ...(d.path ? {} : { "aria-disabled": "true" }), title: d.path ? "" : "There's no shot to play" }), button("3D", calls.open3d), h("span", { class: "mute", style: "font-size:12px" }, "20 more shots. Red ones miss.")));
  if (can) {
    if (d.room) body.push(h("section", { class: "sect" }, h("h3", { class: "label" }, "Room for error", help("How far each one can be off before the ball misses, if everything else is right.")),
      pairs([["Hood", either(...d.room.hood, 1, "°")], ["Flywheel", either(...d.room.rpm, 0, " rpm")], ["Heading", either(...d.room.heading, 1, "°")]])));
    if (d.each.length > 1) body.push(h("section", { class: "sect" }, h("h3", { class: "label" }, `${d.each.length} in a row`, help("Each ball slows the flywheel. These are the chances for each one, and the wheel's speed when it leaves.")),
      h("div", { class: "balls" }, d.each.map((p, i) => h("div", {}, h("b", {}, sayChance(p)), `${n(d.wheel[i])} rpm`)))));
    body.push(h("section", { class: "sect blame" }, h("h3", { class: "label" }, "What throws it off", help("How much of the spread in your shots comes from each one. Pick one to see what doing better would change.")),
      d.blame.filter(b => b.share >= 0.02).slice(0, 5).map(b => h("button", { type: "button", onclick: () => calls.ask(ERROR_KEYS[b.name]) }, h("span", {}, ERROR_NAMES[b.name]), h("span", { class: "track" }, h("i", { style: `width:${100 * b.share}%` })), h("span", { class: "num" }, `${Math.round(100 * b.share)}%`)))));
    const cm = prefs.cm, det = h("section", { class: "sect" }, h("button", { type: "button", class: "btn", "aria-expanded": String(more), onclick: () => { more = !more; showShot(spots); } }, more ? "Fewer numbers" : "More numbers"));
    if (more) det.append(h("div", { style: "height:8px" }), pairs([
      ["Robot at", sayPlace(d.x, d.y)], ["Distance to the opening", inches(d.distance, cm)], v.speed || v.rot ? ["Aims ahead by", `${n(d.lead, 1)}°`] : null,
      ["Ball speed", cm ? `${n(d.speed, 2)} m/s` : `${n(d.speed / 0.3048, 1)} ft/s`], [d.spin < 0 ? "Topspin" : "Backspin", `${n(Math.abs(d.spin))} rpm`], ["Flight time", `${n(d.time, 2)} s`], ["Top of the arc", inches(d.apex, cm)],
      ["Comes in at", `${n(Math.abs(d.entryAngle))}° ${d.entryAngle < 0 ? "up" : "down"}, ${cm ? `${n(d.entrySpeed, 1)} m/s` : `${n(d.entrySpeed / 0.3048, 1)} ft/s`}`],
      ["Each ball slows the wheel", `${n(d.dip)} rpm`], ["Back to speed in", `${n(d.back, 2)} s`],
    ]));
    body.push(det);
  }
  const old = host.querySelector(".body"), top = host.scrollTop, next = h("div", { class: "body", "aria-live": "off" }, body);
  // Keeps the keyboard's place when the part redraws under it.
  const focus = old?.contains(document.activeElement) ? [...old.querySelectorAll("button")].indexOf(document.activeElement) : -1;
  if (old) old.replaceWith(next); else host.append(next);
  if (focus >= 0) next.querySelectorAll("button")[focus]?.focus();
  host.scrollTop = top;
  drawSide();
}
