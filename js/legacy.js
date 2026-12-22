/* Links, saved presets and settings files from before December 2026 still open. They hold only what
   was changed from that version's settings, as the text a person typed: a number, a range like 30-75,
   or nothing, which meant "find it for me". */
import { BALLS } from "../engine/index.js";
import { cleanAll, defaults, FIELDS } from "./settings.js";

const OLD = {
  hood: "30-75", rpm: "", launchH: 14, wheelD: 4, rpmCap: 6000, exitFwd: 0, exitLat: 0, topRatio: 0, compression: 0.4, wheelShare: 20, gripOnset: 0.08,
  eff: 85, inertia: 4, sag: true, burstN: 3, burstGap: 250, recover: 4000, ballType: "nectar", ballD: 3.6, ballM: 41.3, cd: 0.5, magnus: 1, cor: 0.5, corT: 0.8, rhoAir: 1.2,
  robotSize: 18, speed: 0, dirMode: "rel", dirAngle: 90, rot: 0, comp: true, ballsToTip: 5, intakeTime: 3, driveSpeed: 45, tipProof: true,
  eHood: 0.5, eHead: 0.5, eRpm: 30, eSpd: 2, eH: 0.25, ePos: 1, eVel: 3, eRot: 5, eTime: 10, eAero: 20, eMass: 5, eDia: 0.05, eField: 1, kSigma: 2, likelyThr: 70, guarRule: "stat",
  hive: "red", raised: "far", otherRaised: "opposite", res: "auto", pivotZ: 43.95, tilt: 30, mouthZ: 53.5, openW: 20, openShoulder: 7.61, openPeak: 14, lip: 0,
  cellGap: 18.84, cellDepth: 12.04, hiveSep: 25.5, frameW: 49.46, frameD: 38.95,
};
/* What these were called on the old page, for the note about what didn't carry over. */
const GONE = {
  recover: "flywheel recovery", corT: "speed kept along a panel", eH: "exit height error", eMass: "ball mass error", eDia: "ball size error", likelyThr: "Likely threshold", guarRule: "Guaranteed rule",
  ballsToTip: "balls to tip", tilt: "HIVE tilt", pivotZ: "pivot height", openW: "opening width", openShoulder: "opening side height", openPeak: "opening peak", lip: "rim clearance", cellGap: "gap between CELLS",
  cellDepth: "CELL depth", hiveSep: "HIVE spacing", frameW: "frame width", frameD: "frame depth",
};
const SAME = ["hive", "raised", "otherRaised", "launchH", "wheelD", "exitFwd", "exitLat", "compression", "eff", "inertia", "cor", "robotSize", "speed", "dirAngle", "rot", "driveSpeed"];
const ERRORS = ["eHood", "eHead", "eRpm", "eSpd", "ePos", "eVel", "eRot", "eTime", "eAero", "eField"];
/* Asked "find it for me" on the old page; the page now does that in What if. */
const ASKED = { topRatio: "topRatio", magnus: "lift" };

function parse(raw) {
  const t = String(raw ?? "").trim(), m = t.match(/^(-?\d*\.?\d+)\s*(?:-|–|—|\.\.|to)\s*(-?\d*\.?\d+)$/i);
  if (t === "") return { blank: true };
  if (m) return { lo: Math.min(+m[1], +m[2]), hi: Math.max(+m[1], +m[2]) };
  return Number.isFinite(Number(t)) ? { v: Number(t) } : { bad: true };
}

/* cfg: old settings that were changed. Returns { vals, ask, lost }: this page's settings, one to open
   What if on, and the names of any that no longer exist. */
export function fromOld(cfg) {
  const src = cfg && typeof cfg === "object" && !Array.isArray(cfg) ? cfg : {};
  const had = k => Object.hasOwn(src, k) && Object.hasOwn(OLD, k) && String(src[k]) !== String(OLD[k]);
  const text = k => (had(k) ? src[k] : OLD[k]), lost = [], vals = {};
  let ask = null;
  const number = k => { const p = parse(text(k)); if (p.v !== undefined) return p.v; if ((p.blank || p.lo !== undefined) && !ask) ask = ASKED[k] || k; return p.lo !== undefined ? (p.lo + p.hi) / 2 : Number(OLD[k]); };

  for (const k of SAME) vals[k] = typeof OLD[k] === "number" ? number(k) : text(k);
  vals.ball = { nectar: "nectar", pollen: "pollen", mixed: "both" }[text("ballType")] || "nectar";
  if (vals.ball !== "both") for (const k of ["ballD", "ballM"]) { const v = number(k); if (had(k) && v !== BALLS[vals.ball][k]) vals[k] = v; }

  const hood = parse(text("hood"));
  if (hood.v !== undefined) Object.assign(vals, { hoodMode: "fixed", hoodAt: hood.v });
  else Object.assign(vals, hood.lo !== undefined ? { hoodLo: hood.lo, hoodHi: hood.hi } : { hoodLo: 6, hoodHi: 88 });
  const rpm = parse(text("rpm"));
  if (rpm.v !== undefined) Object.assign(vals, { rpmMode: "fixed", rpmAt: rpm.v });
  else if (rpm.hi !== undefined) vals.rpmTop = rpm.hi;
  else if (had("rpmCap")) vals.rpmTop = number("rpmCap");

  vals.topRatio = 100 * number("topRatio");
  vals.burstN = Math.min(number("burstN"), 4); vals.burstGap = number("burstGap") / 1000;
  if (src.sag === false) vals.inertia = FIELDS.inertia.hi;          // "never slows down"
  // Air density is part of drag and lift now.
  const air = had("rhoAir") ? number("rhoAir") / OLD.rhoAir : 1;
  if (had("cd") || air !== 1) vals.cd = number("cd") * air;
  if (had("magnus") || air !== 1) vals.lift = number("magnus") * air;
  // So are how a wheel gives and how grip builds, in the speed passed to the ball.
  if (had("wheelShare") || had("gripOnset")) {
    const sq = vals.compression, passed = (share, onset) => (1 - Math.exp(-sq / Math.max(onset, 1e-6))) * (vals.wheelD / 2 - share / 100 * sq);
    vals.eff *= passed(number("wheelShare"), number("gripOnset")) / passed(OLD.wheelShare, OLD.gripOnset);
  }

  if (text("dirMode") === "field") vals.dirMode = "field";
  vals.lead = text("comp") !== false && text("dirMode") !== "unknown";
  vals.reload = number("intakeTime");
  const wide = 2 / Math.min(Math.max(number("kSigma"), 0.25), 6);    // a ± is two spreads now
  for (const k of ERRORS) vals[k] = number(k) * wide;
  if (had("mouthZ")) vals.hiveUp = number("mouthZ") - OLD.mouthZ;

  for (const k of Object.keys(GONE)) if (had(k)) lost.push(GONE[k]);
  if (!FIELDS[ask]) ask = null;
  return { vals: { ...defaults(), ...cleanAll(vals) }, ask, lost };
}

/* Settings this browser saved itself. Anything never touched moves to today's defaults. */
export function fromOldSaved(all) {
  if (!all || typeof all !== "object") return null;
  const touched = Object.fromEntries(Object.entries(all).filter(([k, v]) => Object.hasOwn(OLD, k) && String(v) !== String(OLD[k])));
  if (!Object.keys(touched).length) return defaults();
  const with_ = fromOld(touched).vals, without = fromOld({}).vals, out = defaults();
  for (const k of Object.keys(with_)) if (with_[k] !== without[k]) out[k] = with_[k];
  return out;
}
