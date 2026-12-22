/* How a map comes back from the workers: a row of numbers for each spot. */
export const AT = { chance: 0, hood: 1, rpm: 2, time: 3, heading: 4, error: 5, why: 6 };
export const PER = 7;
/* What error and why count through. */
export const ERRORS = ["hood", "heading", "wheel", "ball", "spot", "hive", "air", "speed", "turn", "release"];
export const WHYS = ["", "keepout", "close", "flat", "fast", "slow", "short", "edge", "blocked", "bounce", "fixed", "spread"];
