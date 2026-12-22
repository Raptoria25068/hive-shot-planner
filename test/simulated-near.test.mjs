/* Beside the HIVE, where the ball has to get past its own CELL and the other HIVE's. Each chance is
   checked against 1500 shots in reference.mjs, which shares no code with the engine. */
import test from "node:test";
import { settings, NECTAR } from "./helpers.mjs";
import { check } from "./simulated.mjs";

test("beside the HIVE, NECTAR on the move is within 4.5 points", () => check(settings({ ...NECTAR, speed: 40, rot: 60 }), [[63, 45], [81, 45]], 0.045));
test("so is a low shooter", () => check(settings({ raised: "far", launchH: 10 }), [[81, 99]], 0.045));
test("so is NECTAR four in a row", () => check(settings({ ...NECTAR, raised: "far", burstN: 4 }), [[81, 99]], 0.045));
