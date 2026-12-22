/* The shot model. Works the same in a page, a worker and Node. */
export * from "./season.js";
export { MOTORS, topSpeed, shooter } from "./shooter.js";
export { launch, fly, STEP, MAX_POINTS } from "./flight.js";
export { buildHives, capture, closestPass, cellDistance, openingEdges } from "./hive.js";
export { tail, clip, insideChance } from "./chance.js";
export { LEVELS, levelOf, buildCtx, ballCtx, canStand, evalCell, aimSpeed, gridPts } from "./solve.js";
export { spotDetail, insideTrace, geometry } from "./detail.js";
export { AT, PER, ERRORS, WHYS } from "./table.js";
export { predictShot, calibrate, FIT_RANGE } from "./fit.js";
