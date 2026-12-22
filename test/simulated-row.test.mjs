/* A chance is the share of shots that really go in: each one here is checked against 1500 shots
   in reference.mjs, which shares no code with the engine. */
import test from "node:test";
import { settings, NECTAR } from "./helpers.mjs";
import { check } from "./simulated.mjs";

test("four in a row from a slow wheel are within 4 points", () => check(settings({ ...NECTAR, burstN: 4, inertia: 1, burstGap: 0.1 }), [[18, 18], [72, 18], [126, 18]], 0.04));
