/* Every setting: what it's called, its limits and steps, and how it reaches the engine.
   Lengths are kept in inches and shown in the unit picked. */
import { BALLS, MOTORS, topSpeed } from "../engine/index.js";

/* A number: lo and hi are its limits, step is one scroll or arrow press. help shows behind the "?".
   needs(v) returns why a setting can't act right now, or nothing. */
const num = (k, label, unit, def, lo, hi, step, help, more) => ({ k, kind: "number", label, unit, def, lo, hi, step, help, ...more });
const pick = (k, label, def, options, help, more) => ({ k, kind: "pick", label, def, options, help, ...more });
const still = v => (v.speed || v.rot ? "" : "Set a driving or turning speed first");
const unled = v => still(v) || (v.lead ? "" : "Only matters when the robot aims ahead");

export const BASICS = [
  pick("hive", "Your HIVE", "red", [["red", "Red"], ["blue", "Blue"]]),
  pick("raised", "CELL that's up", "aud", [["aud", "Audience side"], ["far", "Far side"]]),
  pick("ball", "Ball", "pollen", [["pollen", "POLLEN"], ["nectar", "NECTAR"], ["both", "Both"]]),
  num("launchH", "Shooter height", "in", 14, 4, 29, 0.5, "From the tiles to the middle of the ball as it leaves the shooter."),
  pick("hoodMode", "Hood", "range", [["range", "Moves"], ["fixed", "Fixed"]], "0° is flat and 90° is straight up. Pick Moves if your robot can change the angle."),
  num("hoodLo", "Lowest angle", "°", 30, 5, 88, 1, "", { when: v => v.hoodMode === "range" }),
  num("hoodHi", "Highest angle", "°", 75, 5, 88, 1, "", { when: v => v.hoodMode === "range" }),
  num("hoodAt", "Angle", "°", 60, 5, 88, 1, "", { when: v => v.hoodMode === "fixed" }),
  pick("rpmMode", "Flywheel", "range", [["range", "Changes"], ["fixed", "One speed"]], "Pick Changes if your robot sets the speed for each shot."),
  num("rpmTop", "Top speed", "rpm", null, 500, 12000, 50, "Leave it blank to use 97% of the motor's free speed.", { auto: v => topSpeed(motorOf(v)), when: v => v.rpmMode === "range" }),
  num("rpmAt", "Speed", "rpm", 3000, 300, 12000, 50, "", { when: v => v.rpmMode === "fixed" }),
  num("wheelD", "Wheel size", "in", 4, 2, 6, 0.25, "Across the flywheel."),
  pick("spinDir", "Spin", "back", [["back", "Backspin"], ["top", "Topspin"]], "Backspin: the flywheel is under the ball. Topspin: it's over the ball, which then drops faster and kicks deeper into the CELL."),
];

export const GROUPS = [
  { id: "shooter", title: "Shooter details", fields: [
    pick("motor", "Motor", "gobilda", Object.entries(MOTORS).map(([k, m]) => [k, m.name])),
    num("motors", "Motors on the wheel", "", 1, 1, 4, 1),
    num("gear", "Wheel turns per motor turn", "", 1, 0.2, 3, 0.05, "0.5 means the wheel turns half as fast as the motor."),
    num("inertia", "Flywheel inertia", "lb·in²", 4, 0.5, 100, 0.5, "How hard the wheel is to slow down. A solid disk is half its weight times its radius squared. Add every part that spins with it."),
    num("burstN", "Balls in a row", "", 4, 1, 4, 1, "A robot can hold 4. The chance shown is the average of them."),
    num("burstGap", "Time between balls", "s", 0.25, 0, 2, 0.05, "", { needs: v => (v.burstN > 1 ? "" : "Only matters with more than one ball in a row") }),
    num("compression", "Ball squeeze", "in", 0.4, 0, 1.2, 0.05, "How much smaller the gap is than the ball."),
    num("eff", "Speed passed to the ball", "%", 85, 30, 100, 1, "What's left after slip. Test shots work this out for you."),
    num("topRatio", "Second wheel speed", "%", 0, -50, 100, 5, "For a second wheel in place of a hood. 0 is a plain hood. 100 matches the flywheel, and the ball doesn't spin. Below 0 it turns the other way: more spin, less speed."),
    num("exitFwd", "Shooter ahead of center", "in", 0, -9, 9, 0.5, "From the middle of the robot to where the ball leaves."),
    num("exitLat", "Shooter left of center", "in", 0, -9, 9, 0.5),
    num("robotSize", "Robot size", "in", 18, 10, 18, 0.5, "One side of the square it takes up."),
  ] },
  { id: "moving", title: "Moving while shooting", fields: [
    num("speed", "Driving speed", "in/s", 0, 0, 100, 5),
    num("rot", "Turning speed", "°/s", 0, -360, 360, 15, "Positive turns left."),
    pick("lead", "Robot aims ahead", true, [[true, "Yes"], [false, "No"]], "Yes: it aims to one side to cancel its own motion. No: the chance is the average over every way it could be driving.", { needs: still }),
    pick("dirMode", "Direction from", "hive", [["hive", "HIVE"], ["field", "Field"]], "HIVE: 0° drives at the HIVE and 90° has it on the right. Field: 0° drives toward the blue wall.", { needs: unled }),
    num("dirAngle", "Direction", "°", 90, 0, 360, 15, "", { needs: unled }),
    num("eVel", "Speed reading off by", "± in/s", 3, 0, 15, 0.5, "", { needs: unled }),
    num("eRot", "Turn reading off by", "± °/s", 5, 0, 30, 1, "", { needs: unled }),
    num("eTime", "Release time off by", "± ms", 10, 0, 100, 5, "", { needs: unled }),
  ] },
  { id: "errors", title: "How far off things get", note: "19 shots in 20 should be within each ±.", fields: [
    num("eHood", "Hood angle", "± °", 0.5, 0, 5, 0.1),
    num("eHead", "Aim", "± °", 0.5, 0, 5, 0.1),
    num("eRpm", "Flywheel speed", "± rpm", 30, 0, 300, 5),
    num("eSpd", "Ball to ball", "± %", 2, 0, 10, 0.5, "How much ball speed changes when nothing else does. Worn balls and uneven feeding cause it."),
    num("ePos", "Robot's position", "± in", 1, 0, 6, 0.25),
    num("eField", "HIVE's position", "± in", 1, 0, 2, 0.25, "The manual lets a field be built 1 in off."),
    num("eAero", "Drag and lift", "± %", 20, 0, 50, 1, "Lower this once your test shots match."),
  ] },
  { id: "ball", title: "Ball and air", fields: [
    num("ballD", "Ball size", "in", null, 2, 4.5, 0.05, "Blank uses the real ball: 3.6 in NECTAR, 2.8 in POLLEN.", { auto: v => ballOf(v).ballD, needs: v => (v.ball === "both" ? "Pick one ball to change its size" : "") }),
    num("ballM", "Ball weight", "g", null, 10, 90, 0.5, "Blank uses the real ball: 41.3 g NECTAR, 24.9 g POLLEN.", { auto: v => ballOf(v).ballM, needs: v => (v.ball === "both" ? "Pick one ball to change its weight" : "") }),
    num("cd", "Drag", "", 0.45, 0.1, 1.2, 0.01, "Drag coefficient. 0.45 is what balls with big holes measure in a wind tunnel. Test shots work this out for you."),
    num("lift", "Spin lift", "", 0.6, 0, 2, 0.05, "Backspin holds the ball up and topspin pulls it down. 1 is a smooth ball and 0 is none. Test shots work this out for you."),
    num("cor", "Bounce", "", 0.5, 0, 0.95, 0.05, "Drop a ball from 36 in and measure how high it bounces. Divide that by 36, then take the square root."),
    num("mu", "Grip", "", 0.25, 0, 1, 0.05, "Friction between the ball and the HIVE, which lets spin change a bounce. Tape two balls together, set them on a CELL's floor and tilt it until they slide: 14° is 0.25 and 22° is 0.4."),
  ] },
  { id: "field", title: "Field", fields: [
    pick("otherRaised", "Other HIVE", "opposite", [["opposite", "Other side up"], ["same", "Same side up"]], "Which of its CELLS is up, next to yours. A shot can hit it."),
    num("hiveUp", "HIVE sits higher by", "in", 0, -6, 6, 0.25, "For a practice HIVE that isn't at the real height."),
  ] },
  { id: "match", title: "Match", hidden: true, fields: [
    num("reload", "Time to pick up balls", "s", 3, 0, 30, 0.5, "To collect one load, once the robot is there."),
    num("driveSpeed", "Average driving speed", "in/s", 45, 5, 120, 5),
  ] },
];

export const FIELDS = {};
for (const f of BASICS) FIELDS[f.k] = f;
for (const g of GROUPS) for (const f of g.fields) FIELDS[f.k] = f;

export const defaults = () => Object.fromEntries(Object.values(FIELDS).map(f => [f.k, f.def]));
const motorOf = v => ({ motor: v.motor, gear: v.gear });
const ballOf = v => BALLS[v.ball] || BALLS.pollen;
/* The fastest the flywheel can go with this motor and gearing. */
export const MOST_RPM = v => topSpeed(motorOf(v));
/* The value in use, with blanks filled in. */
export const valueOf = (f, v) => v[f.k] ?? (f.auto ? f.auto(v) : f.def);

/* Values from links, files and storage are untrusted: only known settings, listed choices and numbers
   within limits get through. */
const isPlain = o => !!o && typeof o === "object" && !Array.isArray(o);
export function clean(f, x) {
  if (f.kind === "pick") return f.options.some(o => o[0] === x) ? x : f.def;
  if (x === null && f.auto) return null;
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  if (typeof n !== "number" || !Number.isFinite(n)) return f.def;
  const v = Math.min(Math.max(n, f.lo), f.hi);
  return f.step >= 1 && !f.unit ? Math.round(v) : Math.round(v * 1e4) / 1e4;
}
export function cleanAll(obj) {
  const out = {};
  if (isPlain(obj)) for (const k of Object.keys(obj)) if (Object.hasOwn(FIELDS, k)) out[k] = clean(FIELDS[k], obj[k]);
  return out;
}
/* Only what differs from the defaults. */
export function changed(v) {
  const d = defaults();
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== d[k]));
}

/* ---------- units ---------- */
const CM = 2.54;
const isLength = f => /\bin\b/.test(f.unit || "") && f.unit !== "lb·in²";
export const unitOf = (f, cm) => (cm && isLength(f) ? f.unit.replace("in", "cm") : f.unit || "");
const digits = step => (step >= 1 ? 0 : step >= 0.1 && Math.abs(step * 10 - Math.round(step * 10)) < 1e-9 ? 1 : 2);
export function show(f, x, cm) {
  const v = cm && isLength(f) ? x * CM : x;
  return String(Number(v.toFixed(Math.max(digits(f.step), 2))));
}
export const read = (f, text, cm) => { const n = Number(String(text).replace(",", ".").replace("−", "-")); return cm && isLength(f) ? n / CM : n; };
/* One step up or down, landing on a round value of the unit shown. */
export function nudge(f, x, by, cm) {
  const k = cm && isLength(f) ? CM : 1, step = cm && isLength(f) ? (f.step < 0.25 ? 0.1 : f.step < 1 ? 1 : f.step) : f.step;
  const at = x * k / step, next = by > 0 ? Math.floor(at + 1e-6) + by : Math.ceil(at - 1e-6) + by;
  return clean(f, next * step / k);
}
export const inches = (x, cm, d = 1) => (cm ? `${(x * CM).toFixed(d)} cm` : `${x.toFixed(d)} in`);

/* ---------- to the engine ---------- */
/* One set of engine settings for each ball: { pollen: P } or both. */
export function engineSettings(v) {
  const P = {};
  for (const f of Object.values(FIELDS)) P[f.k] = valueOf(f, v);
  const lo = Math.min(P.hoodLo, P.hoodHi), hi = Math.max(P.hoodLo, P.hoodHi);
  const out = {
    ...P, topRatio: P.topRatio / 100,
    hood: P.hoodMode === "fixed" ? { mode: "fixed", v: P.hoodAt } : { mode: "range", lo, hi },
    rpm: P.rpmMode === "fixed" ? { mode: "fixed", v: P.rpmAt } : { mode: "range", lo: 0, hi: P.rpmTop },
  };
  for (const k of ["hoodMode", "hoodLo", "hoodHi", "hoodAt", "rpmMode", "rpmTop", "rpmAt", "ball", "reload", "driveSpeed"]) delete out[k];
  if (v.ball !== "both") return { [v.ball]: out };
  return Object.fromEntries(["pollen", "nectar"].map(b => [b, { ...out, ...BALLS[b] }]));
}
/* After your HIVE tips, its other CELL is up. The other HIVE hasn't moved. */
export const tipped = v => ({ ...v, raised: v.raised === "far" ? "aud" : "far", otherRaised: v.otherRaised === "same" ? "opposite" : "same" });

export const PRESETS = {
  "Fixed hood": { hoodMode: "fixed", hoodAt: 65 },
  "Low, light shooter": { launchH: 10, wheelD: 3, inertia: 2 },
  "Tall, heavy wheel": { launchH: 20, inertia: 12, motors: 2 },
  "Shoot while driving": { speed: 30 },
  "Heavy backspin": { topRatio: -40 },
  "Heavy topspin": { spinDir: "top", topRatio: -40 },
};
