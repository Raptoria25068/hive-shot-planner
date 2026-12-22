/* Match: the quickest places to TIP the HIVE from, and how many TIPS that makes. */
import { ballsToTip, BALLS, MATCH_S, STAGED_NECTAR, TIP_POINTS, TIP_RP } from "../engine/index.js";
import { button, FIELDS, h, row } from "./controls.js";
import { ballGrams, chanceGrid, sayChance, tipTime, useGrams } from "./layers.js";
import { moveRobot, sayPlace } from "./field.js";
import { PER } from "./solver.js";
import { state, tipHive } from "./store.js";

export function matchInputs() {
  return h("div", { class: "body" }, ["burstN", "reload", "driveSpeed"].map(k => row(FIELDS[k])),
    h("p", { class: "mute", style: "font-size:12px;line-height:16px;margin-top:8px" }, "Loads come from your LOADING ZONE. Each TIP swaps which CELL is up, so the plan needs a place to shoot into each one."));
}
const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/* Best spot in a set of maps: { x, y, chance, time } or null. */
function quickest(maps, keys) {
  const c = chanceGrid(Object.fromEntries(keys.map(k => [k, maps[k]])), true);
  let best = null;
  for (let i = 0; i < c.v.length; i++) {
    const x = c.xs[i % c.n], y = c.xs[Math.floor(i / c.n)], time = tipTime(c.v[i], x, y);
    if (maps[keys[0]].ok[i] && time < (best?.time ?? Infinity)) best = { x, y, chance: c.v[i], time };
  }
  return best;
}
export function matchPlan(maps, geometryOk) {
  const keys = Object.keys(maps), first = keys.filter(k => !k.endsWith("+")), after = keys.filter(k => k.endsWith("+"));
  const g = ballGrams(maps);
  useGrams(g);
  for (const k of keys) maps[k].ok ||= Array.from({ length: maps[k].n ** 2 }, (_, i) => geometryOk(maps[k].xs[i % maps[k].n], maps[k].xs[Math.floor(i / maps[k].n)]) && maps[k].data[i * PER] === maps[k].data[i * PER]);
  const now = quickest(maps, first), then = after.length ? quickest(maps, after) : null, one = after.length ? quickest(maps, keys) : null;
  const name = r => (r === "aud" ? "audience" : "far"), up = state.vals.raised, down = up === "aud" ? "far" : "aud";
  const go = (p, tip) => button("Put the robot here", () => { if (tip) tipHive(); moveRobot(p.x, p.y); });
  const step = (title, p, tip) => h("li", {}, h("div", { class: "label" }, title), p ? [h("p", {}, h("b", { class: "num" }, `${Math.round(p.time)} s`), " per TIP"), h("p", { class: "mute num" }, `From ${sayPlace(p.x, p.y)} · ${sayChance(p.chance)} go in`), h("div", { class: "bar" }, go(p, tip))] : h("p", {}, "No spot scores often enough."));
  const out = [step(`${name(up)} CELL up`, now, false), after.length ? step(`${name(down)} CELL up`, then, true) : h("li", { class: "mute" }, "Working out the other CELL…")];
  if (one) out.push(step("One spot for both", one, false));
  const body = [h("ol", { class: "steps" }, out)];
  if (now && then) {
    // The first TIP is quicker: 3 NECTAR are already in the CELL.
    const start = STAGED_NECTAR * BALLS.nectar.ballM, at = [tipTime(now.chance, now.x, now.y, start)];
    while (at.length < 40 && at.at(-1) < MATCH_S) at.push(at.at(-1) + (at.length % 2 ? then.time : now.time));
    const tips = at.filter(t => t <= MATCH_S).length;
    body.push(h("section", { class: "sect" }, h("h3", { class: "label" }, "In one match"), h("p", {}, h("b", { style: "font-size:20px" }, `${tips} TIPS`), ` · ${tips * TIP_POINTS} points`),
      h("dl", { class: "pairs", style: "margin-top:8px" }, TIP_RP.flatMap((k, i) => [h("dt", {}, `${k} TIPS, POLLINATOR ${i + 1}`), h("dd", {}, at[k - 1] <= MATCH_S ? `at ${clock(at[k - 1])}` : "not in time")]),
        h("dt", {}, "Balls for each TIP"), h("dd", {}, ballsToTip(g)), h("dt", {}, "For the first one"), h("dd", {}, ballsToTip(g, start))),
      h("p", { class: "mute", style: "font-size:12px;line-height:16px;margin-top:8px" }, "This is a robot working alone and never stopping, for all 2:30. A partner adds to it, and traffic takes away.")));
  }
  return h("div", { class: "body" }, body);
}
