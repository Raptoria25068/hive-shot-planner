/* Why a shot doesn't work, and what to do about it. */
import { state } from "./store.js";

const side = () => (state.vals.raised === "aud" ? "audience" : "far"), other = () => (state.vals.hive === "red" ? "Blue's" : "Red's");
const WHAT = { own: () => "Your raised CELL", ownLow: () => "Your lowered CELL", otherUp: () => `${other()} raised CELL`, otherLow: () => `${other()} lowered CELL`, frame: () => "The HIVE's frame" };
export const inTheWay = what => (WHAT[what] || WHAT.frame)();

/* What keeps more balls in depends on which way they already spin. */
export const bounceTip = () => (state.vals.spinDir === "top" ? "Try a steeper hood." : "Try a steeper hood, or topspin.");

const LONG = {
  close: () => "It's too close to the HIVE. Back up.",
  flat: () => (state.vals.hoodMode === "fixed" ? "The hood is too low to reach the opening from here. Back up, or raise its angle." : "The hood doesn't go high enough from here. Back up, or raise its highest angle."),
  slow: () => (state.vals.rpmMode === "fixed" ? "The ball is too slow from here. Move closer, or raise the speed." : "The flywheel can't spin fast enough from here. Move closer, or raise its top speed."),
  fast: () => (state.vals.rpmMode === "fixed" ? "The ball is too fast from here. Back up, or lower the speed." : "The slowest shot still goes too far. Back up."),
  short: () => "The ball drops before it reaches the opening. Move closer.",
  edge: () => `The opening faces away from here. Go around to the ${side()} side.`,
  bounce: () => `The ball goes in and bounces back out. ${bounceTip()}`,
  fixed: () => (state.vals.hoodMode === "fixed" && state.vals.rpmMode === "fixed" ? "This hood angle and speed don't score from here. Move the robot, or let one of them change." : state.vals.hoodMode === "fixed" ? "This hood angle rarely scores from here. Move the robot, or let the hood move." : "This speed rarely scores from here. Move the robot, or let the speed change."),
  spread: () => "Shots land too far apart from here. Move closer.",
};
export const longWhy = (why, hit) => (why === "blocked" ? `${inTheWay(hit?.what)} is in the way. Go around it.` : (LONG[why] || LONG.spread)());
const SHORT = { close: "Too close", flat: "Hood too low", slow: "Too slow", fast: "Too fast", short: "Falls short", edge: "Opening faces away", blocked: "Something's in the way", bounce: "Bounces out", fixed: "Rarely scores", spread: "Lands too far apart" };
export const shortWhy = why => SHORT[why] || "";
