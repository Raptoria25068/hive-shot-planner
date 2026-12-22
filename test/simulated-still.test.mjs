/* A chance is the share of shots that really go in: each one here is checked against 1500 shots
   in reference.mjs, which shares no code with the engine. */
import test from "node:test";
import { settings, NECTAR } from "./helpers.mjs";
import { check } from "./simulated.mjs";

test("standing still, the chance is within 4 points of thousands of simulated shots", () => check(settings(), [[27, 63], [117, 81], [126, 99], [54, 36], [9, 81]], 0.04));
test("so is NECTAR's", () => check(settings({ ...NECTAR, raised: "far" }), [[9, 99], [117, 81], [135, 63]], 0.04));
