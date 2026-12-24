/* The shooter: how flywheel speed becomes ball speed and spin, how much each ball slows the wheel,
   and how fast the motors bring it back. */
import { IN } from "./season.js";

const RPM = 2 * Math.PI / 60;

/* 12 V numbers from each maker: free speed (rpm) and stall torque (N·m). */
export const MOTORS = {
  gobilda: { name: "goBILDA 6000 rpm", rpm: 6000, torque: 0.1442 },   // 5203-2402-0001, 1.47 kg·cm
  rev: { name: "REV HD Hex", rpm: 6000, torque: 0.105 },              // REV-41-1291, bare
};
const HOLDS = 0.9;            // share of free speed a motor can hold against friction and a used battery
const WHEEL_SQUEEZE = 0.2;    // share of the squeeze the wheel's tread takes; the ball takes the rest
const GRIP_IN = 0.08;         // squeeze at which slip mostly stops

export function topSpeed(P) {
  const m = MOTORS[P.motor] || MOTORS.gobilda;
  return m.rpm * HOLDS * (P.gear > 0 ? P.gear : 1);
}

/* The ball rolls between the wheel and the hood, so it leaves at the average of their surface speeds,
   less slip. Both push on it, and the wheel loses the angular momentum it gives: for a fixed hood that
   is 5/6 of the ball's momentum, for a ball with its mass in its shell. */
export function shooter(P, r, m) {
  const squeeze = Math.max(P.compression, 0) * IN;
  const share = P.wheelShare === undefined ? WHEEL_SQUEEZE : P.wheelShare / 100;
  const Rc = Math.max(P.wheelD / 2 * IN - share * squeeze, 0.2 * P.wheelD / 2 * IN);
  const re = Math.max(r - (1 - share) * squeeze / 2, 0.3 * r);
  const onset = P.gripOnset === undefined ? GRIP_IN : P.gripOnset;
  const grip = onset > 0 ? 1 - Math.exp(-Math.max(P.compression, 0) / onset) : 1;
  const top = Math.min(Math.max(P.topRatio || 0, -0.5), 2);
  const kv = Math.min(Math.max(P.eff / 100, 0.01), 1) * grip * (1 + top) / 2;   // ball speed / wheel surface speed
  const spin = (1 - top) / (1 + top);                                          // as a share of rolling
  const I = Math.max(P.inertia, 0.01) * 0.45359237 * IN * IN;
  const wheelPush = (1 + (2 / 3) * (r / re) ** 2 * spin) / 2, hoodPush = 1 - wheelPush;
  const q = P.sag === false ? 0 : m * kv * Rc * Rc * (wheelPush + top * hoodPush) / I;

  const motor = MOTORS[P.motor] || MOTORS.gobilda, gear = P.gear > 0 ? P.gear : 1;
  const free = motor.rpm * gear, torque = motor.torque * Math.max(1, Math.round(P.motors || 1)) / gear;
  const tau = I * free * RPM / torque;
  return {
    Rc, re, grip, kv, I,
    roll: P.spinDir === "top" ? -spin : spin,  // backspin is positive
    dip: q / (1 + q),                          // share of the set speed one ball takes
    vPerRpm: RPM * kv * Rc / (1 + q),          // m/s of ball per rpm set before the shot
    /* Wheel speed `gap` seconds after a ball leaves it at `rpm`, at full power until it reaches `set`. */
    after: (rpm, gap, set) => Math.min(set, P.recover !== undefined
      ? rpm + P.recover * gap : Math.max(rpm, free - (free - rpm) * Math.exp(-gap / tau))),
  };
}
