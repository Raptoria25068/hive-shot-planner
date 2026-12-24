/* Shared by the engine tests: the page's default settings, as the engine takes them. */
import * as engine from "../engine/index.js";
export { engine };
export const { IN, DEG } = engine;

export const settings = (change = {}) => ({
  hood: { mode: "range", lo: 30, hi: 75 }, rpm: { mode: "range", lo: 0 },
  launchH: 14, exitFwd: 0, exitLat: 0, wheelD: 4, spinDir: "back", topRatio: 0, compression: 0.4, eff: 85, inertia: 4,
  motor: "gobilda", motors: 1, gear: 1, burstN: 1, burstGap: 0.25,
  ballD: 2.8, ballM: 24.9, cd: 0.45, lift: 0.6, cor: 0.5, mu: 0.25,
  robotSize: 18, speed: 0, dirMode: "hive", dirAngle: 90, rot: 0, lead: true,
  eHood: 0.5, eHead: 0.5, eRpm: 30, eSpd: 2, ePos: 1, eVel: 3, eRot: 5, eTime: 10, eAero: 20, eField: 1,
  hive: "red", raised: "aud", otherRaised: "opposite", hiveUp: 0,
  ...change,
});
export const NECTAR = engine.BALLS.nectar;

/* A best shot as reference.mjs wants it, for ball k of a row. */
export const asFired = (c, r, x, y, k = 0) => ({
  x, y, hood: r.best.alpha, heading: r.best.psi, rpm: r.best.v / c.vPerRpm, share: c.ballSpeeds(r.best.v / c.vPerRpm)[k],
  vPerRpm: c.vPerRpm, spinPerMps: c.roll / c.re, drive: [r.S.vrx, r.S.vry],
});
export const spots = (step, from = 9) => {
  const out = [];
  for (let y = from; y <= 135; y += step) for (let x = from; x <= 135; x += step) out.push([x, y]);
  return out;
};
