/* A chance is the share of shots that really go in: each one here is checked against 1500 shots
   in reference.mjs, which shares no code with the engine. */
import test from "node:test";
import { settings } from "./helpers.mjs";
import { check } from "./simulated.mjs";

test("so is a shot on the move, turning, with the shooter off center", () => check(settings({ speed: 40, dirAngle: 60, rot: 60, exitFwd: 5, exitLat: 2 }), [[126, 45], [18, 45], [126, 72]], 0.045));
test("a shot that isn't led is within 6 points", () => check(settings({ speed: 15, lead: false, rot: 30, exitFwd: 4 }), [[72, 18], [99, 18], [126, 18]], 0.06));
